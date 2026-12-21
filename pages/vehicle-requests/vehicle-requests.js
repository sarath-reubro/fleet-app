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
      size: 'modal-xl',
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
          <div class="col-md-4" id="aprStartWrap">
            <label class="form-label fw-semibold">Confirmed Start*</label>
            <input type="datetime-local" id="aprStart" class="form-control" value="${global.UI.esc(initStart)}">
          </div>
          <div class="col-md-4" id="aprEndWrap">
            <label class="form-label fw-semibold">Expected End*</label>
            <input type="datetime-local" id="aprEnd" class="form-control" value="${global.UI.esc(initEnd)}">
          </div>
          <div class="col-md-4 ${vClass === 'Goods' ? 'd-none' : ''}" id="aprPaxWrap">
            <label class="form-label fw-semibold">Passenger Count*</label>
            <input type="number" min="1" id="aprPax" class="form-control" value="${req.passengers || 1}">
          </div>
          <div class="col-md-6" id="aprVehWrap">
            <label class="form-label fw-semibold" id="aprVehLabel">Assign Vehicle (${vClass})*</label>
            <select id="aprVeh" class="form-select"></select>
          </div>
          <div class="col-md-6" id="aprDrvWrap">
            <label class="form-label fw-semibold">Assign Driver*</label>
            <select id="aprDrv" class="form-select"></select>
          </div>
          ${isAirport ? `
            <div class="col-md-3">
              <label class="form-label fw-semibold">Flight Number</label>
              <input type="text" id="aprFlight" class="form-control" placeholder="e.g. EK-512">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Flight time</label>
              <input type="time" id="aprFlightTime" class="form-control">
            </div>
          ` : ''}
          <div class="col-12">
            <label class="form-label fw-semibold">Approval Remarks</label>
            <input type="text" id="aprRemarks" class="form-control" placeholder="Optional approval remarks">
          </div>
          <div class="col-12" id="aprCanGo"></div>
          <div class="col-12" id="aprDay"></div>
          <div class="col-12"><div id="aprPlanWarn" class="small"></div></div>
          <div class="col-12 border-top pt-3">
            <div class="fw-semibold mb-2">How should this be planned?</div>
            <div class="row g-2" id="aprModes">
              <div class="col-md-3"><button type="button" class="btn btn-outline-primary w-100 apr-mode" data-mode="new">New trip</button></div>
              <div class="col-md-3"><button type="button" class="btn btn-outline-primary w-100 apr-mode" data-mode="add">Add to a trip</button></div>
              <div class="col-md-3"><button type="button" class="btn btn-outline-primary w-100 apr-mode" data-mode="combine">Combine</button></div>
              <div class="col-md-3"><button type="button" class="btn btn-outline-primary w-100 apr-mode" data-mode="outside">Outside vehicle</button></div>
              ${req.outside_self_arrange ? `<div class="col-md-3"><button type="button" class="btn btn-outline-primary w-100 apr-mode" data-mode="head">${global.UI.esc(global.UI.departmentName(req.department_id))} arranges it</button></div>` : ''}
            </div>
            <div id="aprAddBox" class="mt-3 d-none">
              <label class="form-label fw-semibold" for="aprAddTrip">Trip</label>
              <select id="aprAddTrip" class="form-select"></select>
              <div id="aprAddPreview" class="small text-muted mt-2"></div>
            </div>
            <div id="aprCombineBox" class="mt-3 d-none">
              <div class="small text-muted mb-1">Tick the other pending requests. Suggested ones are first.</div>
              <div id="aprCombineList"></div>
            </div>
            <div id="aprOutsideBox" class="mt-3 d-none">
              <div class="row g-2">
                <div class="col-md-4"><label class="form-label fw-semibold" for="aprOutType">Vehicle type</label><select id="aprOutType" class="form-select"></select></div>
                <div class="col-md-4"><label class="form-label fw-semibold" for="aprOutArranger">Arranger</label><select id="aprOutArranger" class="form-select"></select></div>
                <div class="col-md-4"><label class="form-label fw-semibold" for="aprOutNote">Note</label><input id="aprOutNote" class="form-control" placeholder="Optional"></div>
              </div>
              <div id="aprOutHint" class="small text-muted mt-2"></div>
            </div>
            <div class="form-check mt-3" id="aprReleaseWrap">
              <input class="form-check-input" type="checkbox" id="aprRelease">
              <label class="form-check-label" for="aprRelease">Release the driver from production for this trip</label>
            </div>
          </div>
        </div>
      `,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
        <button type="button" id="aprConfirmBtn" class="btn btn-success">Approve and create trip</button>`
    });

    function planRequestIds() {
      if (planMode !== 'combine') return [req.id];
      const extra = [...modalEl.querySelectorAll('.apr-combine:checked')].map(x => x.value);
      return [req.id, ...extra];
    }
    function classForPlan() {
      const classes = planRequestIds().map(id => {
        const row = global.StorageService.getById('vehicleRequests', id);
        const c = row ? global.StorageService.getById('tripTypes', row.trip_type_id) : null;
        return c ? (c.classification || 'Passenger') : vClass;
      });
      if (classes.includes('Goods')) return 'Goods';
      return vClass;
    }
    function refreshResources() {
      const sDt = modalEl.querySelector('#aprStart').value;
      const eDt = modalEl.querySelector('#aprEnd').value;
      const pax = Number(modalEl.querySelector('#aprPax').value || 1);
      const dateStr = (sDt || '').slice(0, 10);
      const useClass = classForPlan();
      const planned = planRequestIds().map(id => global.StorageService.getById('vehicleRequests', id)).filter(Boolean);

      const vehLabel = modalEl.querySelector('#aprVehLabel');
      if (vehLabel) vehLabel.textContent = `Assign Vehicle (${useClass})*`;
      const vehSel = modalEl.querySelector('#aprVeh');
      const prevVeh = vehSel.value;
      const weight = planned.reduce((a, r) => a + (r.goods_items || []).reduce((x, g) => x + (Number(g.weight_kg) || 0), 0), 0);
      const seats = useClass === 'Goods' ? 0 : planned.reduce((a, r) => a + (Number(r.passengers) || 0), 0) || pax;
      const vehEvals = global.StorageService.getAll('vehicles').map(v =>
        global.TripSheetHelpers.evaluateVehicleForTrip(v, sDt, eDt, useClass, seats, weight, null)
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

    const RS = global.RequestService;
    const actor = () => RS.actorAdmin();
    let planMode = 'new';
    function showBox(id) {
      ['aprAddBox', 'aprCombineBox', 'aprOutsideBox'].forEach(x => modalEl.querySelector('#' + x).classList.toggle('d-none', x !== id));
    }
    function driverNeedsRelease() {
      const did = modalEl.querySelector('#aprDrv').value;
      const sDt = modalEl.querySelector('#aprStart').value;
      if (!did || !sDt) return false;
      const drv = global.StorageService.getDriverWithUser(did);
      if (!drv || !global.StorageService.isPartTime(drv)) return false;
      const st = global.OpsService.getDriverStatusAt(did, sDt.slice(0, 10), sDt.slice(11, 16));
      return !!(st && st.code === 'production');
    }
    function confirmLabel() {
      if (planMode === 'add') {
        const opt = modalEl.querySelector('#aprAddTrip option:checked');
        const num = opt && opt.value ? String(opt.textContent || '').split('·')[0].trim() : 'the trip';
        return `Add to ${num}`;
      }
      if (planMode === 'combine') {
        const n = 1 + modalEl.querySelectorAll('.apr-combine:checked').length;
        return `Combine ${n} requests into one trip`;
      }
      if (planMode === 'outside') {
        const opt = modalEl.querySelector('#aprOutType option:checked');
        const name = opt ? opt.textContent.trim() : 'vehicle';
        const word = name ? name.charAt(0).toLowerCase() + name.slice(1) : 'vehicle';
        return `Approve: outside ${word}`;
      }
      if (planMode === 'head') return `Approve: ${global.UI.departmentName(req.department_id)} arranges it`;
      return 'Approve and create trip';
    }
    function applyModeFields() {
      const company = planMode === 'new' || planMode === 'combine';
      modalEl.querySelector('#aprStartWrap').classList.toggle('d-none', planMode === 'add');
      modalEl.querySelector('#aprEndWrap').classList.toggle('d-none', planMode === 'add');
      modalEl.querySelector('#aprVehWrap').classList.toggle('d-none', !company);
      modalEl.querySelector('#aprDrvWrap').classList.toggle('d-none', !company);
      modalEl.querySelector('#aprPaxWrap').classList.toggle('d-none', planMode !== 'new' || classForPlan() === 'Goods');   // combined: the sum of the requests
      modalEl.querySelector('#aprReleaseWrap').classList.toggle('d-none', !(company && driverNeedsRelease()));
      const btn = modalEl.querySelector('#aprConfirmBtn');
      if (btn) btn.textContent = confirmLabel();
    }
    function paintPlanHints() {
      const warn = modalEl.querySelector('#aprPlanWarn');
      const lines = [];
      const sDt = modalEl.querySelector('#aprStart').value;
      const eDt = modalEl.querySelector('#aprEnd').value;
      const vid = modalEl.querySelector('#aprVeh').value;
      const did = modalEl.querySelector('#aprDrv').value;
      if (sDt && eDt && vid && did && eDt > sDt) {
        const conflicts = global.TripSheetHelpers.findTripConflicts(vid, did, sDt, eDt, null);
        if (conflicts.length) lines.push(`<div class="text-danger">Busy: ${conflicts.map(c => global.UI.esc(c.ref + ' (' + c.resource + ')')).join(', ')}. A clash blocks the plan.</div>`);
      }
      if (req.priority === 'Flexible' && req.window_from && req.needed_by && sDt && (sDt < req.window_from.slice(0, 16) || sDt > req.needed_by.slice(0, 16))) {
        lines.push('<div class="text-warning-emphasis">This start is outside the flexible window.</div>');
      }
      const drv = did ? global.StorageService.getDriverWithUser(did) : null;
      const opt = did ? modalEl.querySelector(`#aprDrv option[value="${did}"]`) : null;
      if (opt && /Overtime|In production|break/i.test(opt.textContent)) lines.push(`<div>${global.UI.esc(opt.textContent)}</div>`);
      if ((planMode === 'new' || planMode === 'combine') && driverNeedsRelease()) lines.push('<div>The driver is in production at this time. Tick the release below.</div>');
      warn.innerHTML = lines.join('');
      const blocked = lines.some(l => l.includes('A clash blocks'));
      const confirm = modalEl.querySelector('#aprConfirmBtn');
      if (confirm) confirm.disabled = blocked && (planMode === 'new' || planMode === 'combine');
      applyModeFields();
      const day = modalEl.querySelector('#aprDay');
      if (did && sDt) {
        const strip = RS.driverDay(did, sDt.slice(0, 10));
        day.innerHTML = strip ? `<div class="small border rounded p-2"><div class="fw-semibold mb-1">${global.UI.esc(strip.text)}</div>${strip.items.map(i => `<div>${global.UI.esc(i.text)}${i.can_add ? ' · can add' : ''}</div>`).join('')}</div>` : '';
      } else day.innerHTML = '';
    }
    function planForm() {
      const sDt = modalEl.querySelector('#aprStart').value;
      const eDt = modalEl.querySelector('#aprEnd').value;
      return {
        date: (sDt || '').slice(0, 10), start_time: (sDt || '').slice(11, 16), end_time: (eDt || '').slice(11, 16),
        vehicle_id: modalEl.querySelector('#aprVeh').value, driver_id: modalEl.querySelector('#aprDrv').value,
        remarks: modalEl.querySelector('#aprRemarks').value.trim(),
        release: !!(modalEl.querySelector('#aprRelease') && modalEl.querySelector('#aprRelease').checked),
        passengers: vClass === 'Goods' ? 0 : Number(modalEl.querySelector('#aprPax').value || 1),
        flight_number: modalEl.querySelector('#aprFlight') ? modalEl.querySelector('#aprFlight').value.trim() : '',
        flight_time: modalEl.querySelector('#aprFlightTime') ? modalEl.querySelector('#aprFlightTime').value : ''
      };
    }
    function finishPlan(res) {
      const errEl = modalEl.querySelector('#aprErr');
      if (!res.ok) {
        errEl.textContent = res.error || 'Could not plan this request.';
        errEl.classList.remove('d-none');
        if (res.field === 'conflicts') errEl.classList.add('alert');
        return;
      }
      modal.hide();
      const warns = (res.warnings || []).join(' ');
      global.UI.toast(`Request ${req.request_number} planned.${warns ? ' ' + warns : ''}`);
      if (onDone) onDone();
    }
    function wirePlanChoices() {
      const withGo = RS.canGoWith(req.id);
      const go = modalEl.querySelector('#aprCanGo');
      const cards = [...withGo.trips.map(t => `<div class="border rounded p-2 mb-1 d-flex justify-content-between gap-2"><div><div class="fw-semibold">${global.UI.esc(t.text)}</div></div><button type="button" class="btn btn-sm btn-outline-primary apr-join" data-job="${t.job_id}">Add to trip</button></div>`),
        ...withGo.requests.map(r => `<label class="border rounded p-2 mb-1 d-flex gap-2"><input type="checkbox" class="apr-join-req" value="${r.request_id}"><span>${global.UI.esc(r.text)}</span></label>`)];
      go.innerHTML = cards.length ? `<div class="fw-semibold mb-1">Can go with</div>${cards.join('')}` : '';
      const addSel = modalEl.querySelector('#aprAddTrip');
      const day = (modalEl.querySelector('#aprStart').value || req.requested_start || '').slice(0, 10);
      const suggested = new Set(withGo.trips.map(t => t.job_id));
      const trips = global.StorageService.peek('jobs').filter(j => ['Assigned', 'Unassigned', 'Planned', 'Pending Assignment'].includes(j.status) && j.vehicle_mode !== 'outside' && (j.date === day || suggested.has(j.id)));
      trips.sort((a, b) => (suggested.has(a.id) ? 0 : 1) - (suggested.has(b.id) ? 0 : 1) || String(a.planned_start).localeCompare(String(b.planned_start)));
      addSel.innerHTML = trips.map(j => `<option value="${j.id}">${global.UI.esc((j.trip_number || j.job_number) + ' · ' + global.StorageService.getDriverName(j.driver_id) + ' · ' + global.ValidationService.formatDayShort(j.date) + ' ' + (j.planned_start || '').slice(11, 16))}${suggested.has(j.id) ? ' · suggested' : ''}</option>`).join('') || '<option value="">No planned trip that day</option>';
      const others = RS.inbox().filter(r => r.id !== req.id && r.status === 'Pending');
      const near = new Set(withGo.requests.map(r => r.request_id));
      others.sort((a, b) => (near.has(a.id) ? 0 : 1) - (near.has(b.id) ? 0 : 1));
      modalEl.querySelector('#aprCombineList').innerHTML = others.map(r => `<label class="d-flex gap-2 small mb-1"><input type="checkbox" class="apr-combine" value="${r.id}" ${near.has(r.id) ? 'checked' : ''}><span>${global.UI.esc(r.id + ' · ' + global.UI.departmentName(r.department_id) + ' · ' + r.priority)}</span></label>`).join('') || '<div class="small text-muted">No other pending request.</div>';
      const types = global.StorageService.getAll('vehicleTypes').filter(t => t.status !== 'Inactive');
      modalEl.querySelector('#aprOutType').innerHTML = types.map(t => `<option value="${t.id}" ${t.id === req.vehicle_type_id ? 'selected' : ''}>${global.UI.esc(t.name)}</option>`).join('');
      const arrangers = global.StorageService.peek('users').filter(u => u.status === 'Active' && ['Production Manager', 'Department Head'].includes(u.role) && global.StorageService.roleCan(u.role, 'arrange_outside'));
      const admin = global.AuthService.getCurrentAdmin();
      const me = admin ? arrangers.find(u => u.email && admin.email && u.email.toLowerCase() === admin.email.toLowerCase()) : null;
      modalEl.querySelector('#aprOutArranger').innerHTML = arrangers.map(u => `<option value="${u.id}" ${me && u.id === me.id ? 'selected' : ''}>${global.UI.esc(u.first_name + ' ' + u.last_name + (u.role === 'Department Head' ? ' · ' + global.UI.departmentName(u.department_id) : ''))}</option>`).join('');
      const type = req.vehicle_type_id ? global.StorageService.getById('vehicleTypes', req.vehicle_type_id) : null;
      const owned = !type || (!type.outside_only && global.StorageService.peek('vehicles').some(v => v.vehicle_type_id === type.id && v.status === 'Active'));
      const head = !!req.outside_self_arrange;
      // The boxes under "Can go with" say what is really combined: ticked only while Combine is chosen.
      function syncJoin() {
        modalEl.querySelectorAll('.apr-join-req').forEach(box => {
          const other = modalEl.querySelector(`.apr-combine[value="${box.value}"]`);
          box.checked = planMode === 'combine' && !!other && other.checked;
        });
      }
      function setMode(mode) {
        planMode = mode;
        modalEl.querySelectorAll('.apr-mode').forEach(b => b.classList.toggle('btn-primary', b.dataset.mode === mode));
        modalEl.querySelectorAll('.apr-mode').forEach(b => b.classList.toggle('btn-outline-primary', b.dataset.mode !== mode));
        syncJoin();
        showBox(mode === 'add' ? 'aprAddBox' : mode === 'combine' ? 'aprCombineBox' : mode === 'outside' ? 'aprOutsideBox' : '');
        refreshResources();
        paintPlanHints();
      }
      modalEl.querySelectorAll('.apr-mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
      modalEl.querySelectorAll('.apr-combine').forEach(box => box.addEventListener('change', () => { if (planMode === 'combine') { syncJoin(); refreshResources(); paintPlanHints(); } }));
      modalEl.querySelector('#aprAddTrip').addEventListener('change', () => { if (planMode === 'add') applyModeFields(); });
      modalEl.querySelector('#aprOutType').addEventListener('change', () => { if (planMode === 'outside') applyModeFields(); });
      modalEl.querySelectorAll('.apr-join-req').forEach(box => box.addEventListener('change', () => {
        // Ticking one here means "take this one along"; unticking the last one goes back to a trip of its own.
        if (planMode !== 'combine') modalEl.querySelectorAll('.apr-combine').forEach(x => { x.checked = false; });
        const other = modalEl.querySelector(`.apr-combine[value="${box.value}"]`);
        if (other) other.checked = box.checked;
        setMode(modalEl.querySelector('.apr-combine:checked') ? 'combine' : 'new');
      }));
      modalEl.querySelectorAll('.apr-join').forEach(b => b.addEventListener('click', () => {
        addSel.value = b.dataset.job;
        setMode('add');
      }));
      setMode(head ? 'head' : (!owned ? 'outside' : 'new'));
      if (!owned) modalEl.querySelector('#aprOutHint').textContent = 'This will be an outside vehicle. The company has none of this type.';
      paintPlanHints();
    }

    ['#aprStart', '#aprEnd', '#aprPax', '#aprVeh'].forEach(sel => {
      modalEl.querySelector(sel).addEventListener('change', () => { refreshResources(); paintPlanHints(); });
    });
    modalEl.querySelector('#aprDrv').addEventListener('change', paintPlanHints);
    refreshResources();
    wirePlanChoices();

    modalEl.querySelector('#aprConfirmBtn').addEventListener('click', () => {
      const latestReq = global.StorageService.getById('vehicleRequests', req.id);
      if (!latestReq || latestReq.status !== 'Pending' || latestReq.linked_job_id) {
        global.UI.toast('Request was already approved or processed.', 'danger');
        modal.hide();
        return;
      }
      const errEl = modalEl.querySelector('#aprErr');
      errEl.classList.add('d-none');
      if (planMode === 'add') {
        const id = modalEl.querySelector('#aprAddTrip').value;
        if (!id) { errEl.textContent = 'Choose a trip.'; errEl.classList.remove('d-none'); return; }
        finishPlan(RS.addToTrip(req.id, id, actor()));
        return;
      }
      if (planMode === 'outside') {
        const sDt = modalEl.querySelector('#aprStart').value;
        finishPlan(RS.planOutside([req.id], {
          vehicle_type_id: modalEl.querySelector('#aprOutType').value,
          arranger_user_id: modalEl.querySelector('#aprOutArranger').value,
          date: (sDt || '').slice(0, 10), start_time: (sDt || '').slice(11, 16), end_time: (modalEl.querySelector('#aprEnd').value || '').slice(11, 16),
          note: modalEl.querySelector('#aprOutNote').value.trim()
        }, actor()));
        return;
      }
      if (planMode === 'head') {
        finishPlan(RS.approveHeadArrangement(req.id, actor()));
        return;
      }
      const sDt = modalEl.querySelector('#aprStart').value;
      const eDt = modalEl.querySelector('#aprEnd').value;
      const vid = modalEl.querySelector('#aprVeh').value;
      const did = modalEl.querySelector('#aprDrv').value;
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
      if (driverNeedsRelease() && !modalEl.querySelector('#aprRelease').checked) {
        errEl.textContent = 'The driver is in production at that time. Tick the release from production, or choose another driver.';
        errEl.classList.remove('d-none');
        return;
      }
      const ids = planMode === 'combine' ? planRequestIds() : [req.id];
      finishPlan(RS.planNewTrip(ids, planForm(), actor(), planMode === 'new' ? { legacyEndPoint: true } : {}));
    });
    modalEl.querySelectorAll('#aprStart, #aprEnd, #aprPax, #aprVeh, #aprDrv, #aprRemarks, #aprFlight, #aprFlightTime').forEach(el => {
      if (!el) return;
      const clear = () => {
        const err = modalEl.querySelector('#aprErr');
        if (err) { err.textContent = ''; err.classList.add('d-none'); }
      };
      el.addEventListener('input', clear);
      el.addEventListener('change', clear);
    });
  }

  function openRejectRequestModal(req, onDone) {
    if (req.status !== 'Pending') {
      global.UI.toast('Only Pending requests can be rejected.', 'warning');
      return;
    }
    global.UI.confirmDialog({
      title: `Reject ${req.request_number}`,
      message: `Reject ${req.request_number} from ${global.StorageService.getUserFullName(req.requester_id)}? No trip will be created.`,
      confirmLabel: 'Reject Request',
      confirmClass: 'btn-danger',
      requireReason: true,
      reasonLabel: 'Rejection Reason*',
      reasonPlaceholder: 'Enter mandatory rejection reason...',
      onConfirm: reason => {
        const res = global.RequestService.rejectRequest(req.id, reason, global.RequestService.actorAdmin());
        if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
        global.UI.toast(`Request ${req.request_number} rejected.`);
        if (onDone) onDone();
      }
    });
  }

  const REQ_STATUSES = ['Pending', 'Change requested', 'Approved', 'In progress', 'Completed', 'Partly done', 'Rejected', 'Cancelled'];
  const esc = (v) => global.UI.esc(v);

  function weekdayOf(stamp) {
    const day = String(stamp || '').slice(0, 10);
    if (!day) return '';
    const label = global.ValidationService.formatDayShort(day);
    return label === '—' ? '' : label.split(' ')[0];
  }
  function clockOf(stamp) { return String(stamp || '').slice(11, 16); }
  function requestWhen(r) {
    if (r.priority === 'Flexible' && (r.window_from || r.needed_by)) {
      return `Any time ${weekdayOf(r.window_from)} ${clockOf(r.window_from)}, by ${weekdayOf(r.needed_by)} ${clockOf(r.needed_by)}`;
    }
    const at = r.fixed_at || r.requested_start;
    if (!at) return '—';
    return `${global.ValidationService.formatDayShort(String(at).slice(0, 10))} ${clockOf(at)}`;
  }
  function askedStopTasks(r) {
    if (!r || r.status !== 'Change requested' || !r.change_request) return null;
    const t = r.change_request.tasks || (r.change_request.changes && r.change_request.changes.tasks);
    return t && t.length ? t : null;
  }
  function stopText(r) {
    const asked = askedStopTasks(r);
    const tasks = asked || global.RequestService.tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled');
    const names = tasks.map(t => global.StorageService.getLocationName(t.location_id)).filter(n => n && n !== '—');
    if (!names.length) {
      const drop = global.StorageService.getLocationName(r.drop_location_id);
      return drop && drop !== '—' ? drop : '—';
    }
    if (names.length === 1) return names[0];
    return `${names[0]} +${names.length - 1} more`;
  }
  function baseLocationId() {
    const locs = global.StorageService.getAll('locations').filter(l => l.status === 'Active');
    const named = locs.find(l => l.id === 'LOC-001' || /MSPV/i.test(l.name || ''));
    return (named || locs[0] || {}).id || '';
  }
  function companyOwnsType(typeId) {
    const t = typeId ? global.StorageService.getById('vehicleTypes', typeId) : null;
    if (!t || t.outside_only) return false;
    return global.StorageService.peek('vehicles').some(v => v.vehicle_type_id === typeId && v.status === 'Active');
  }
  function priWord(p) {
    if (p === 'Emergency') return 'Emergency';
    if (p === 'Flexible') return 'Flexible';
    return 'Fixed time';
  }
  function userLabel(u) {
    if (!u) return '—';
    return `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.name || '—';
  }
  function fieldErr(name) {
    return `<div class="text-danger small mt-1 d-none" data-vr-err="${name}"></div>`;
  }
  function goodsKey(g) {
    const w = g.weight_kg === '' || g.weight_kg == null ? '' : Number(g.weight_kg);
    return `${g.material}|${Number(g.quantity)}|${g.unit}|${w}`;
  }
  function goodsUntouched(formItems, stored) {
    return (formItems || []).map(goodsKey).join(';') === (stored || []).map(goodsKey).join(';');
  }
  function showFieldErrors(root, errors) {
    root.querySelectorAll('[data-vr-err]').forEach(el => { el.textContent = ''; el.classList.add('d-none'); });
    const rest = [];
    Object.entries(errors || {}).forEach(([k, msg]) => {
      const el = root.querySelector(`[data-vr-err="${k}"]`);
      if (el) { el.textContent = msg; el.classList.remove('d-none'); }
      else rest.push(msg);
    });
    if (rest.length) global.UI.toast(rest[0], 'danger');
  }
  const changeLines = (r) => global.RequestService.changeLines(r);

  function matchesRequest(r, state) {
    if (state.department !== 'All' && r.department_id !== state.department) return false;
    if (state.priority !== 'All' && (r.priority || 'Fixed') !== state.priority) return false;
    if (state.category !== 'All' && r.trip_type_id !== state.category) return false;
    if (state.date) {
      const blobs = [r.fixed_at, r.window_from, r.needed_by, r.requested_start].filter(Boolean).map(x => String(x).slice(0, 10));
      if (!blobs.includes(state.date)) return false;
    }
    if (state.query) {
      const q = state.query.toLowerCase();
      const who = global.StorageService.getUserFullName(r.requester_id);
      const blob = `${r.request_number} ${r.purpose || ''} ${who} ${global.UI.departmentName(r.department_id)} ${stopText(r)}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  }

  global.Router.register('/vehicle-requests', ({ container, query }) => {
    const rawStatus = (query && query.get('status')) || 'Open';
    const statusWord = /^open$/i.test(rawStatus) ? 'Open' : rawStatus;
    const rawPri = query && query.get('priority');
    let state = {
      query: '',
      department: 'All',
      date: '',
      status: ['Open', 'All', ...REQ_STATUSES].includes(statusWord) ? statusWord : 'Open',
      priority: ['Fixed', 'Flexible', 'Emergency'].includes(rawPri) ? rawPri : 'All',
      category: 'All',
      page: 1
    };

    function render() {
      const all = global.StorageService.getAll('vehicleRequests');
      const tripTypes = global.StorageService.getAll('tripTypes');
      const deps = global.RequestService.departments({ includeGeneral: true, includeInactive: true });
      const pool = all.filter(r => matchesRequest(r, { ...state, status: 'All' }));
      const counts = { Open: 0 };
      REQ_STATUSES.forEach(s => { counts[s] = pool.filter(r => r.status === s).length; });
      counts.Open = pool.filter(r => r.status === 'Pending' || r.status === 'Change requested').length;
      let rows;
      if (state.status === 'Open') {
        const allow = new Set(pool.filter(r => r.status === 'Pending' || r.status === 'Change requested').map(r => r.id));
        rows = global.RequestService.inbox().filter(r => allow.has(r.id));
      } else if (state.status === 'All') {
        rows = global.StorageService.withNewestFirst(pool);
      } else {
        rows = global.StorageService.withNewestFirst(pool.filter(r => r.status === state.status));
      }
      const paged = global.StorageService.paginate(rows, state.page, 12);
      const tab = (id, label) => `<li class="nav-item"><button type="button" class="nav-link ${state.status === id ? 'active fw-bold' : ''}" data-vr-tab="${id}">${label} <span class="badge bg-secondary-subtle text-dark ms-1">${counts[id] || 0}</span></button></li>`;

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Trip requests',
          subtitle: 'Requests come from the app. Approving one plans the trip and tells the requester who is coming.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Trip requests' }],
          actionsHtml: `
            <a href="#/vehicle-requests/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>New request</a>
            <button type="button" id="exportReqBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>`
        })}
        <ul class="nav nav-tabs mb-3 r7-status-tabs">
          ${tab('Open', 'Open')}
          ${REQ_STATUSES.map(s => tab(s, s)).join('')}
        </ul>
        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold" for="reqSearch">Search</label>
              <input type="text" id="reqSearch" class="form-control form-control-sm" placeholder="Request, person or purpose" value="${esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold" for="reqDepF">Department</label>
              <select id="reqDepF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${deps.map(d => `<option value="${d.id}" ${state.department === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold" for="reqPriF">Priority</label>
              <select id="reqPriF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${['Emergency', 'Fixed', 'Flexible'].map(p => `<option value="${p}" ${state.priority === p ? 'selected' : ''}>${priWord(p)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold" for="reqTypeF">Category</label>
              <select id="reqTypeF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${tripTypes.map(t => `<option value="${t.id}" ${state.category === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold" for="reqDateF">Date</label>
              <input type="date" id="reqDateF" class="form-control form-control-sm" value="${esc(state.date)}">
            </div>
            <div class="col-md-1">
              <button type="button" id="reqReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>
        <div class="enterprise-card">
          <div class="r7-fit">
            <table class="table table-enterprise align-middle mb-0">
              <thead>
                <tr><th>Request</th><th>Department</th><th>Requester</th><th>Category</th><th>Stops</th><th>Priority</th><th>Time</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(r => `
                  <tr>
                    <td>
                      <a href="#/vehicle-requests/detail/${r.id}" class="fw-semibold text-decoration-none"><code>${esc(r.request_number)}</code></a>
                      ${r.outside_self_arrange ? `<div class="small">Outside: ${esc(global.UI.departmentName(r.department_id))} arranges</div>` : ''}
                      ${r.priority === 'Emergency' ? '<div class="small text-danger fw-semibold">Emergency</div>' : ''}
                      ${r.status === 'Change requested' ? '<div class="small text-warning-emphasis fw-semibold">Change requested</div>' : ''}
                    </td>
                    <td class="small">${esc(global.UI.departmentName(r.department_id))}</td>
                    <td class="small">${esc(global.StorageService.getUserFullName(r.requester_id))}</td>
                    <td class="small">${esc(global.StorageService.getTripTypeName(r.trip_type_id))}</td>
                    <td class="small">${esc(stopText(r))}</td>
                    <td>${global.UI.priorityBadge(r.priority || 'Fixed')}</td>
                    <td class="small">${esc(requestWhen(r))}</td>
                    <td>${global.UI.statusBadge(r.status)}</td>
                    <td>
                      <div class="r7-row-actions">
                        <a href="#/vehicle-requests/detail/${r.id}" class="btn btn-outline-secondary btn-sm">Open</a>
                        ${r.status === 'Pending' ? `
                          <button type="button" class="btn btn-success vr-approve-btn" data-id="${r.id}">Approve</button>
                          <button type="button" class="btn btn-outline-danger vr-reject-btn" data-id="${r.id}">Reject</button>
                        ` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="9">${global.UI.emptyState('No requests match.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>`;

      container.querySelectorAll('[data-vr-tab]').forEach(b => b.addEventListener('click', () => { state.status = b.getAttribute('data-vr-tab'); state.page = 1; render(); }));
      container.querySelector('#reqSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqDepF').addEventListener('change', e => { state.department = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqPriF').addEventListener('change', e => { state.priority = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqTypeF').addEventListener('change', e => { state.category = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqDateF').addEventListener('change', e => { state.date = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqReset').addEventListener('click', () => { state = { query: '', department: 'All', date: '', status: 'Open', priority: 'All', category: 'All', page: 1 }; render(); });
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
        global.ExportService.exportToExcel('fdms_vehicle_requests.xlsx', 'Requests', rows, [
          { label: 'Request', key: 'request_number' },
          { label: 'Department', value: r => global.UI.departmentName(r.department_id) },
          { label: 'Requester', value: r => global.StorageService.getUserFullName(r.requester_id) },
          { label: 'Employee', value: r => global.StorageService.getUserFullName(r.requester_id) },
          { label: 'Category', value: r => global.StorageService.getTripTypeName(r.trip_type_id) },
          { label: 'Trip Category', value: r => global.StorageService.getTripTypeName(r.trip_type_id) },
          { label: 'Stops', value: r => stopText(r) },
          { label: 'Priority', value: r => priWord(r.priority || 'Fixed') },
          { label: 'Time', value: r => requestWhen(r) },
          { label: 'Purpose', key: 'purpose' },
          { label: 'Start', key: 'requested_start' },
          { label: 'Status', key: 'status' },
          { label: 'Linked Trip', key: 'linked_job_id' }
        ]);
      });
    }
    render();
  });

  function renderRequestForm({ container, params }) {
    const RS = global.RequestService;
    const editing = params && params.id ? global.StorageService.getById('vehicleRequests', params.id) : null;
    if (params && params.id && !editing) {
      global.UI.toast('This request was not found.', 'danger');
      global.Router.navigate('/vehicle-requests');
      return;
    }
    let draft = null;
    if (!editing) {
      try { draft = JSON.parse(sessionStorage.getItem('r7RequestDraft') || 'null'); } catch (e) { draft = null; }
      sessionStorage.removeItem('r7RequestDraft');
    }
    const ref = global.StorageService.getRefDate();
    const existingTasks = editing ? RS.tasksOfRequest(editing.id).filter(t => t.status !== 'Cancelled') : [];
    const seedTasks = (draft && draft.tasks) || existingTasks.map(t => ({
      location_id: t.location_id, activity: t.activity || 'drop', description: t.description || '', contact_name: t.contact_name || '', contact_phone: t.contact_phone || ''
    }));
    const form = {
      department_id: (editing && editing.department_id) || (draft && draft.department_id) || '',
      requester_id: (editing && editing.requester_id) || '',
      trip_type_id: (editing && editing.trip_type_id) || (draft && draft.trip_type_id) || '',
      priority: (editing && editing.priority) || (draft && draft.priority) || 'Fixed',
      fixed_at: (editing && editing.fixed_at) || (draft && draft.fixed_at) || `${ref}T14:00`,
      window_from: (editing && editing.window_from) || (draft && draft.window_from) || `${ref}T08:00`,
      needed_by: (editing && editing.needed_by) || (draft && draft.needed_by) || `${ref}T17:00`,
      start_location_id: (editing && editing.start_location_id) || (draft && draft.start_location_id) || baseLocationId(),
      passengers: editing ? editing.passengers : (draft && draft.passengers) || 1,
      passenger_names: (editing && editing.passenger_names) || (draft && draft.passenger_names) || '',
      goods_items: (editing && editing.goods_items && editing.goods_items.length) ? editing.goods_items.map(g => ({ ...g })) : ((draft && draft.goods_items) || [{ material: '', quantity: 1, unit: 'Pieces', weight_kg: '' }]),
      vehicle_type_id: (editing && editing.vehicle_type_id) || (draft && draft.vehicle_type_id) || '',
      outside_self_arrange: !!(editing && editing.outside_self_arrange) || !!(draft && draft.outside_self_arrange),
      return_needed: !!(editing && editing.return_needed) || !!(draft && draft.return_needed),
      return_time: (editing && editing.return_time) || (draft && draft.return_time) || '',
      purpose: (editing && editing.purpose) || (draft && draft.purpose) || '',
      instructions: (editing && editing.instructions) || (draft && draft.instructions) || '',
      attachment: (editing && editing.attachment) || '',
      copied_from_request_id: (draft && draft.copied_from_request_id) || null
    };
    let stops = seedTasks.length ? seedTasks : [{ location_id: '', activity: 'drop', description: '', contact_name: '', contact_phone: '' }];

    function read() {
      form.department_id = container.querySelector('#vrDep')?.value || '';
      form.requester_id = container.querySelector('#vrRequester')?.value || '';
      form.trip_type_id = container.querySelector('#vrCat')?.value || '';
      form.priority = container.querySelector('#vrPri')?.value || 'Fixed';
      form.fixed_at = container.querySelector('#vrFixed')?.value || '';
      form.window_from = container.querySelector('#vrFrom')?.value || '';
      form.needed_by = container.querySelector('#vrBy')?.value || '';
      form.start_location_id = container.querySelector('#vrStartLoc')?.value || form.start_location_id;
      form.passengers = Number(container.querySelector('#vrPax')?.value || 1);
      form.passenger_names = container.querySelector('#vrPaxNames')?.value || '';
      form.vehicle_type_id = container.querySelector('#vrVehType')?.value || '';
      form.outside_self_arrange = !!container.querySelector('#vrSelfArrange')?.checked;
      form.return_needed = !!container.querySelector('#vrReturn')?.checked;
      form.return_time = container.querySelector('#vrReturnTime')?.value || '';
      form.purpose = container.querySelector('#vrPurpose')?.value || '';
      form.instructions = container.querySelector('#vrNote')?.value || '';
      const goods = [];
      container.querySelectorAll('.vr-gi').forEach(row => {
        goods.push({
          material: row.querySelector('.vr-gi-mat')?.value || '',
          quantity: Number(row.querySelector('.vr-gi-qty')?.value || 0),
          unit: row.querySelector('.vr-gi-unit')?.value || 'Pieces',
          weight_kg: row.querySelector('.vr-gi-wt')?.value || ''
        });
      });
      if (goods.length) form.goods_items = goods;
      const next = [];
      container.querySelectorAll('.vr-stop').forEach(row => {
        next.push({
          location_id: row.querySelector('.vr-stop-loc')?.value || '',
          activity: row.querySelector('.vr-stop-act')?.value || 'other',
          description: row.querySelector('.vr-stop-do')?.value || '',
          contact_name: row.querySelector('.vr-stop-cname')?.value || '',
          contact_phone: row.querySelector('.vr-stop-cphone')?.value || ''
        });
      });
      if (next.length) stops = next;
    }

    function paint() {
      const cats = global.StorageService.getAll('tripTypes').filter(t => t.status !== 'Inactive' || t.id === form.trip_type_id);
      const cat = cats.find(c => c.id === form.trip_type_id) || cats[0];
      if (cat && !form.trip_type_id) form.trip_type_id = cat.id;
      const isGoods = cat && cat.classification === 'Goods';
      const emergencyOk = !!(cat && cat.is_emergency);
      if (!emergencyOk && form.priority === 'Emergency') form.priority = 'Fixed';
      const types = global.StorageService.getAll('vehicleTypes').filter(t => t.status !== 'Inactive' || t.id === form.vehicle_type_id);
      const heads = RS.departmentHeads(form.department_id);
      const headIds = new Set(heads.map(h => h.id));
      const others = global.StorageService.peek('users').filter(u => u.status === 'Active' && u.department_id === form.department_id && !headIds.has(u.id));
      const admin = global.AuthService.getCurrentAdmin();
      const me = admin ? global.StorageService.peek('users').find(u => u.email && admin.email && u.email.toLowerCase() === admin.email.toLowerCase()) : null;
      const people = [...heads, ...others];
      if (me && !people.some(u => u.id === me.id)) people.push(me);
      if (form.requester_id && !people.some(u => u.id === form.requester_id)) {
        const cur = global.StorageService.getById('users', form.requester_id);
        if (cur) people.unshift(cur);
      }
      const activities = RS.ACTIVITIES;
      const units = ['Pieces', 'Bundles', 'Kilograms', 'Tonnes', 'Boxes', 'Other'];
      const outside = form.vehicle_type_id && !companyOwnsType(form.vehicle_type_id);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: editing ? `Edit ${editing.request_number}` : 'New request',
          subtitle: editing ? 'A pending request changes at once. An approved one that has not started becomes Change requested.' : 'Raise a request on behalf of a department.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Trip requests', hash: '#/vehicle-requests' }, { label: editing ? editing.request_number : 'New' }]
        })}
        <div class="enterprise-card p-4">
          <div id="vrFormErr" class="alert alert-danger py-2 small d-none"></div>
          <div class="row g-3">
            <div class="col-md-4">
              <label class="form-label fw-semibold" for="vrDep">Department*</label>
              ${global.UI.departmentSelect({ id: 'vrDep', includeGeneral: true, value: form.department_id, placeholder: 'Choose the department', required: true })}
              ${fieldErr('department_id')}
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold" for="vrRequester">Requester*</label>
              <select id="vrRequester" class="form-select">
                <option value="">Choose who it is for</option>
                ${people.map(u => `<option value="${u.id}" ${form.requester_id === u.id ? 'selected' : ''}>${esc(userLabel(u))}${headIds.has(u.id) ? ' · head' : ''}</option>`).join('')}
              </select>
              ${fieldErr('requester_id')}
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold" for="vrCat">Category*</label>
              <select id="vrCat" class="form-select">
                ${cats.map(c => `<option value="${c.id}" ${form.trip_type_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              ${fieldErr('trip_type_id')}
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold" for="vrPri">Priority*</label>
              <select id="vrPri" class="form-select">
                ${emergencyOk ? `<option value="Emergency" ${form.priority === 'Emergency' ? 'selected' : ''}>Emergency</option>` : ''}
                <option value="Fixed" ${form.priority === 'Fixed' ? 'selected' : ''}>Fixed time</option>
                <option value="Flexible" ${form.priority === 'Flexible' ? 'selected' : ''}>Flexible</option>
              </select>
              ${emergencyOk ? '' : `<div class="form-text">${esc(cat ? cat.name : 'This category')} cannot be raised as Emergency.</div>`}
              ${fieldErr('priority')}
            </div>
            ${form.priority === 'Flexible' ? `
              <div class="col-md-4">
                <label class="form-label fw-semibold" for="vrFrom">From*</label>
                <input type="datetime-local" id="vrFrom" class="form-control" value="${esc(String(form.window_from || '').slice(0, 16))}">
                ${fieldErr('window_from')}
              </div>
              <div class="col-md-4">
                <label class="form-label fw-semibold" for="vrBy">Needed by*</label>
                <input type="datetime-local" id="vrBy" class="form-control" value="${esc(String(form.needed_by || '').slice(0, 16))}">
                ${fieldErr('needed_by')}
              </div>
            ` : `
              <div class="col-md-4">
                <label class="form-label fw-semibold" for="vrFixed">${form.priority === 'Emergency' ? 'When*' : 'Date and time*'}</label>
                <input type="datetime-local" id="vrFixed" class="form-control" value="${esc(String(form.fixed_at || '').slice(0, 16))}">
                ${fieldErr('fixed_at')}
              </div>
            `}
            <div class="col-md-6">
              ${global.PlacePicker.html({ name: 'start_location_id', label: 'Start place', value: form.start_location_id, required: true })}
              ${fieldErr('start_location_id')}
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold" for="vrVehType">Vehicle type needed</label>
              <select id="vrVehType" class="form-select">
                <option value="">Any</option>
                ${types.map(t => `<option value="${t.id}" ${form.vehicle_type_id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
              ${outside ? '<div class="form-text" id="vrOutsideHint">This will be an outside vehicle.</div>' : '<div class="form-text" id="vrOutsideHint"></div>'}
              ${fieldErr('vehicle_type_id')}
            </div>
            <div class="col-12">
              <div class="form-check">
                <input class="form-check-input" type="checkbox" id="vrSelfArrange" ${form.outside_self_arrange ? 'checked' : ''}>
                <label class="form-check-label" for="vrSelfArrange">Outside vehicle, the department arranges it</label>
              </div>
              <div class="form-text">The arranger is a head of the department.</div>
              ${fieldErr('outside_self_arrange')}
            </div>
          </div>

          <div class="d-flex justify-content-between align-items-center mt-4 mb-2">
            <div class="fw-semibold">Stops</div>
            <button type="button" class="btn btn-outline-primary btn-sm" id="vrAddStop">Add stop</button>
          </div>
          ${fieldErr('tasks')}
          <div id="vrStops">
            ${stops.map((s, i) => `
              <div class="border rounded p-3 mb-2 vr-stop">
                <div class="row g-2">
                  <div class="col-md-4">${global.PlacePicker.html({ name: 'stop_' + i, label: 'Place', value: s.location_id, required: true })}</div>
                  <div class="col-md-3">
                    <label class="form-label fw-semibold">Activity*</label>
                    <select class="form-select vr-stop-act">
                      ${Object.keys(activities).map(k => `<option value="${k}" ${s.activity === k ? 'selected' : ''}>${esc(activities[k])}</option>`).join('')}
                    </select>
                  </div>
                  <div class="col-md-5">
                    <label class="form-label fw-semibold">What to do</label>
                    <input type="text" class="form-control vr-stop-do" value="${esc(s.description || '')}" maxlength="200">
                  </div>
                  <div class="col-md-4">
                    <label class="form-label fw-semibold">Contact name</label>
                    <input type="text" class="form-control vr-stop-cname" value="${esc(s.contact_name || '')}">
                  </div>
                  <div class="col-md-4">
                    <label class="form-label fw-semibold">Contact phone</label>
                    <input type="text" class="form-control vr-stop-cphone" value="${esc(s.contact_phone || '')}">
                  </div>
                  <div class="col-md-4 d-flex align-items-end gap-1">
                    <button type="button" class="btn btn-outline-secondary btn-sm vr-stop-up" data-i="${i}" aria-label="Move stop up" ${i === 0 ? 'disabled' : ''}>Up</button>
                    <button type="button" class="btn btn-outline-secondary btn-sm vr-stop-dn" data-i="${i}" aria-label="Move stop down" ${i === stops.length - 1 ? 'disabled' : ''}>Down</button>
                    <button type="button" class="btn btn-outline-danger btn-sm vr-stop-rm" data-i="${i}" ${stops.length < 2 ? 'disabled' : ''}>Remove</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>

          ${isGoods ? `
            <div class="fw-semibold mt-3 mb-2">Goods</div>
            ${fieldErr('goods_items')}
            ${form.goods_items.map((g, i) => `
              <div class="row g-2 mb-2 vr-gi">
                <div class="col-md-4"><input type="text" class="form-control vr-gi-mat" placeholder="Material" value="${esc(g.material || '')}" aria-label="Material"></div>
                <div class="col-md-2"><input type="number" min="1" class="form-control vr-gi-qty" value="${g.quantity || 1}" aria-label="Quantity"></div>
                <div class="col-md-3"><select class="form-select vr-gi-unit" aria-label="Unit">${units.map(u => `<option ${g.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
                <div class="col-md-2"><input type="number" min="0" class="form-control vr-gi-wt" placeholder="kg" value="${g.weight_kg ?? ''}" aria-label="Weight kg"></div>
                <div class="col-md-1"><button type="button" class="btn btn-outline-danger btn-sm vr-gi-rm" data-i="${i}" aria-label="Remove item">×</button></div>
              </div>
            `).join('')}
            <button type="button" class="btn btn-outline-primary btn-sm" id="vrAddGoods">Add item</button>
          ` : `
            <div class="row g-3 mt-1">
              <div class="col-md-3">
                <label class="form-label fw-semibold" for="vrPax">Passengers*</label>
                <input type="number" min="1" id="vrPax" class="form-control" value="${form.passengers || 1}">
                ${fieldErr('passengers')}
              </div>
              <div class="col-md-5">
                <label class="form-label fw-semibold" for="vrPaxNames">Passenger names</label>
                <input type="text" id="vrPaxNames" class="form-control" value="${esc(form.passenger_names || '')}">
              </div>
            </div>
          `}

          <div class="row g-3 mt-1">
            <div class="col-md-3">
              <div class="form-check mt-4">
                <input class="form-check-input" type="checkbox" id="vrReturn" ${form.return_needed ? 'checked' : ''}>
                <label class="form-check-label" for="vrReturn">Return needed</label>
              </div>
            </div>
            <div class="col-md-3 ${form.return_needed ? '' : 'd-none'}">
              <label class="form-label fw-semibold" for="vrReturnTime">Return time</label>
              <input type="time" id="vrReturnTime" class="form-control" value="${esc(form.return_time || '')}">
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold" for="vrPurpose">Purpose*</label>
              <input type="text" id="vrPurpose" class="form-control" maxlength="200" value="${esc(form.purpose || '')}">
              ${fieldErr('purpose')}
            </div>
            <div class="col-md-8">
              <label class="form-label fw-semibold" for="vrNote">Note for the driver</label>
              <input type="text" id="vrNote" class="form-control" maxlength="300" value="${esc(form.instructions || '')}">
              ${fieldErr('instructions')}
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold" for="vrAttach">Attachment</label>
              <input type="file" id="vrAttach" class="form-control">
              <div class="form-text">${form.attachment ? esc(form.attachment) : 'Optional'}</div>
            </div>
          </div>
          <div class="d-flex justify-content-end gap-2 mt-4">
            <a href="#/vehicle-requests" class="btn btn-outline-secondary">Cancel</a>
            <button type="button" class="btn btn-primary" id="vrSave">${editing ? 'Save changes' : 'Submit request'}</button>
          </div>
        </div>`;

      const startHidden = container.querySelector('[data-name="start_location_id"] input[type="hidden"]');
      if (startHidden) startHidden.id = 'vrStartLoc';
      container.querySelectorAll('.vr-stop').forEach((row, i) => {
        const hidden = row.querySelector('input[type="hidden"]');
        if (hidden) { hidden.classList.add('vr-stop-loc'); hidden.dataset.i = String(i); }
      });
      global.PlacePicker.bind(container, { commit: 'save' });

      const rerender = () => { read(); paint(); };
      container.querySelector('#vrDep').addEventListener('change', rerender);
      container.querySelector('#vrCat').addEventListener('change', rerender);
      container.querySelector('#vrPri').addEventListener('change', rerender);
      container.querySelector('#vrVehType').addEventListener('change', rerender);
      container.querySelector('#vrReturn').addEventListener('change', rerender);
      container.querySelector('#vrSelfArrange').addEventListener('change', () => { read(); });
      container.querySelector('#vrAddStop').addEventListener('click', () => {
        read();
        stops.push({ location_id: '', activity: isGoods ? 'deliver' : 'drop', description: '', contact_name: '', contact_phone: '' });
        paint();
      });
      container.querySelectorAll('.vr-stop-up').forEach(b => b.addEventListener('click', () => {
        read();
        const i = Number(b.dataset.i);
        if (i > 0) { [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]]; paint(); }
      }));
      container.querySelectorAll('.vr-stop-dn').forEach(b => b.addEventListener('click', () => {
        read();
        const i = Number(b.dataset.i);
        if (i < stops.length - 1) { [stops[i + 1], stops[i]] = [stops[i], stops[i + 1]]; paint(); }
      }));
      container.querySelectorAll('.vr-stop-rm').forEach(b => b.addEventListener('click', () => {
        read();
        stops.splice(Number(b.dataset.i), 1);
        paint();
      }));
      container.querySelector('#vrAddGoods')?.addEventListener('click', () => {
        read();
        form.goods_items.push({ material: '', quantity: 1, unit: 'Pieces', weight_kg: '' });
        paint();
      });
      container.querySelectorAll('.vr-gi-rm').forEach(b => b.addEventListener('click', () => {
        read();
        form.goods_items.splice(Number(b.dataset.i), 1);
        if (!form.goods_items.length) form.goods_items.push({ material: '', quantity: 1, unit: 'Pieces', weight_kg: '' });
        paint();
      }));
      container.querySelector('#vrAttach').addEventListener('change', e => {
        if (e.target.files[0]) form.attachment = e.target.files[0].name;
      });
      container.querySelector('#vrSave').addEventListener('click', () => {
        read();
        const errEl = container.querySelector('#vrFormErr');
        errEl.classList.add('d-none');
        if (!form.requester_id) {
          showFieldErrors(container, { requester_id: 'Choose who the request is for.' });
          return;
        }
        const payload = {
          department_id: form.department_id,
          requester_id: form.requester_id,
          trip_type_id: form.trip_type_id,
          priority: form.priority,
          fixed_at: form.priority === 'Flexible' ? null : form.fixed_at,
          window_from: form.priority === 'Flexible' ? form.window_from : null,
          needed_by: form.priority === 'Flexible' ? form.needed_by : null,
          start_location_id: form.start_location_id,
          tasks: stops,
          passengers: isGoods ? (editing ? editing.passengers : 0) : form.passengers,
          passenger_names: isGoods ? (editing ? (editing.passenger_names || '') : '') : form.passenger_names,
          goods_items: isGoods ? (editing && goodsUntouched(form.goods_items, editing.goods_items) ? editing.goods_items : form.goods_items) : (editing ? editing.goods_items : []),
          return_needed: form.return_needed,
          return_time: form.return_needed ? (form.return_time || '') : (editing ? editing.return_time : ''),
          vehicle_type_id: form.vehicle_type_id || null,
          outside_self_arrange: form.outside_self_arrange,
          purpose: form.purpose,
          instructions: form.instructions,
          attachment: form.attachment || null,
          copied_from_request_id: form.copied_from_request_id
        };
        const res = editing
          ? RS.editRequest(editing.id, payload, RS.actorAdmin())
          : RS.createRequest(payload, RS.actorAdmin());
        if (!res.ok) {
          showFieldErrors(container, res.errors || { form: res.error });
          if (res.error && !(res.errors && Object.keys(res.errors).length)) {
            errEl.textContent = res.error;
            errEl.classList.remove('d-none');
          }
          return;
        }
        const id = res.request.id;
        global.UI.toast(res.mode === 'change_requested' ? `${id} is change requested. Keep the plan or plan again.` : (editing ? 'Request saved.' : `Request ${id} submitted.`));
        global.Router.navigate(`/vehicle-requests/detail/${id}`);
      });
    }
    paint();
  }

  global.Router.register('/vehicle-requests/add', renderRequestForm);
  global.Router.register('/vehicle-requests/edit/:id', renderRequestForm);

  global.Router.register('/vehicle-requests/detail/:id', ({ container, params }) => {
    function renderDetail() {
      const r = global.StorageService.getById('vehicleRequests', params.id);
      if (!r) {
        global.UI.toast('Vehicle request not found.', 'danger');
        global.Router.navigate('/vehicle-requests');
        return;
      }
      const RS = global.RequestService;
      const emp = global.StorageService.getById('users', r.requester_id);
      const linkedJob = r.linked_job_id ? global.StorageService.getById('jobs', r.linked_job_id) : null;
      const trips = RS.tripsOfRequest(r);
      const job = linkedJob || trips[0] || null;
      const tripNo = job ? (job.trip_number || job.job_number) : '';
      const tasks = RS.tasksOfRequest(r.id);
      const askedTasks = askedStopTasks(r);
      const timeline = RS.requestTimeline(r.id);
      const open = ['Pending', 'Change requested'].includes(r.status);
      const withGo = open ? RS.canGoWith(r.id) : { trips: [], requests: [] };
      const changes = r.status === 'Change requested' ? changeLines(r) : [];
      const waiting = global.StorageService.peek('tripChangeRequests').filter(c => c.request_id === r.id && c.status === 'Waiting');
      const booking = job ? RS.outsideBookingForJob(job.id) : null;
      const drv = job && job.driver_id ? global.StorageService.getDriverWithUser(job.driver_id) : null;
      const veh = job && job.vehicle_id ? global.StorageService.getById('vehicles', job.vehicle_id) : null;
      const at = r.planned_at || (job && job.planned_start) || '';
      let planned = '';
      if (job && job.vehicle_mode === 'outside') {
        planned = `Outside vehicle${at ? ', ' + weekdayOf(at) + ' ' + clockOf(at) : ''}${booking && booking.arranger_user_id ? ', arranged by ' + global.StorageService.getUserFullName(booking.arranger_user_id) : ''}`;
      } else if (at && (drv || veh)) {
        const first = drv ? drv.full_name.split(' ')[0] : '—';
        const vehTxt = veh ? `${veh.registration_number} ${veh.model || veh.make || ''}`.trim() : '';
        planned = `Planned for ${weekdayOf(at)} ${clockOf(at)}, ${first}${vehTxt ? ', ' + vehTxt : ''}`;
      }
      const canEdit = ['Pending', 'Approved', 'Change requested'].includes(r.status);
      const canCancel = !['Completed', 'Partly done', 'Rejected', 'Cancelled'].includes(r.status);
      const inProgress = r.status === 'In progress' || trips.some(j => j.status === 'On Trip');
      const otherOpen = trips.flatMap(j => RS.requestIdsOfTrip(j)).filter(id => {
        if (id === r.id) return false;
        const o = global.StorageService.getById('vehicleRequests', id);
        return o && !['Cancelled', 'Rejected', 'Completed', 'Partly done'].includes(o.status);
      });

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `Trip request ${r.request_number}`,
          subtitle: r.purpose || '',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Trip requests', hash: '#/vehicle-requests' }, { label: r.request_number }],
          actionsHtml: `
            <a href="#/vehicle-requests" class="btn btn-outline-secondary btn-sm">Back to list</a>
            ${canEdit ? `<a href="#/vehicle-requests/edit/${r.id}" class="btn btn-outline-primary btn-sm" id="vrdEditBtn">Edit</a>` : ''}
            ${r.status === 'Pending' ? `<button type="button" id="vrdApproveBtn" class="btn btn-success btn-sm">Approve</button><button type="button" id="vrdRejectBtn" class="btn btn-danger btn-sm">Reject</button>` : ''}
            ${r.status === 'Partly done' ? `<button type="button" id="vrdAgainBtn" class="btn btn-primary btn-sm">Request again</button>` : ''}
            ${job ? `<a href="#/trip-sheets/detail/${job.id}" class="btn btn-primary btn-sm">Open trip (${esc(tripNo)})</a>` : ''}
            ${canCancel ? `<button type="button" id="vrdCancelBtn" class="btn btn-outline-danger btn-sm">Cancel request</button>` : ''}`
        })}
        <div class="enterprise-card p-4 mb-3">
          <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
            <h5 class="fw-bold mb-0">${esc(r.request_number)} · ${esc(global.StorageService.getTripTypeName(r.trip_type_id))}</h5>
            <div class="d-flex gap-2 align-items-center">${global.UI.priorityBadge(r.priority || 'Fixed')} ${global.UI.statusBadge(r.status)}</div>
          </div>
          <div class="row g-3 small">
            <div class="col-md-4"><div class="text-muted">Department</div><div class="fw-semibold">${esc(global.UI.departmentName(r.department_id))}</div></div>
            <div class="col-md-4"><div class="text-muted">Requested by</div><div class="fw-semibold">${emp ? esc(emp.first_name + ' ' + emp.last_name + ' (' + (emp.employee_id || '') + ')') : '—'}</div></div>
            <div class="col-md-4"><div class="text-muted">When</div><div class="fw-semibold">${esc(requestWhen(r))}</div></div>
            <div class="col-md-4"><div class="text-muted">Start</div><div class="fw-semibold">${esc(global.StorageService.getLocationName(r.start_location_id || r.pickup_location_id))}</div></div>
            <div class="col-md-4"><div class="text-muted">Passengers</div><div class="fw-semibold">${r.passengers || '—'}${r.passenger_names ? ' · ' + esc(r.passenger_names) : ''}</div></div>
            <div class="col-md-4"><div class="text-muted">Return</div><div class="fw-semibold">${r.return_needed ? esc(r.return_time || 'Yes') : 'No'}</div></div>
            <div class="col-md-6"><div class="text-muted">Purpose</div><div>${esc(r.purpose || '—')}</div></div>
            <div class="col-md-6"><div class="text-muted">Note for the driver</div><div>${esc(r.instructions || '—')}</div></div>
            ${(r.goods_items || []).length ? `<div class="col-12"><div class="text-muted">Goods</div><div>${(r.goods_items || []).map(g => `${esc(g.material)}: ${esc(g.quantity)} ${esc(g.unit)}${g.weight_kg ? ' (' + g.weight_kg + ' kg)' : ''}`).join('; ')}</div></div>` : ''}
            ${r.flight_number || r.flight_time ? `<div class="col-md-4"><div class="text-muted">Flight</div><div class="fw-semibold">${esc(r.flight_number || '—')}${r.flight_time ? ' at ' + esc(r.flight_time) : ''}</div></div>` : ''}
            ${r.hospital_mode ? `<div class="col-md-4"><div class="text-muted">Hospital</div><div class="fw-semibold">${esc(r.hospital_mode)}</div></div>` : ''}
            ${r.attachment ? `<div class="col-md-4"><div class="text-muted">Attachment</div><div class="fw-semibold">${esc(typeof r.attachment === 'object' ? (r.attachment.name || r.attachment.filename || 'File') : r.attachment)}</div></div>` : ''}
            ${r.outside_self_arrange ? `<div class="col-12"><span class="status-badge badge-soft-warning">Outside: ${esc(global.UI.departmentName(r.department_id))} arranges</span></div>` : ''}
            ${planned ? `<div class="col-12"><div class="fw-semibold" id="vrdPlanned">${esc(planned)}</div>${drv ? `<div class="small"><a href="#/drivers/detail/${drv.id}">${esc(drv.full_name)}</a>${veh ? ` · <a href="#/vehicles/detail/${veh.id}">${esc(veh.registration_number)}</a>` : ''}</div>` : ''}${booking ? `<div class="small"><a href="#/outside-vehicles/detail/${booking.id}">Outside booking ${esc(booking.status)}</a></div>` : ''}</div>` : ''}
            ${r.cancel_reason ? `<div class="col-12"><div class="text-muted">Cancelled</div><div>${esc(r.cancel_reason)}</div></div>` : ''}
            <div class="col-md-4"><div class="text-muted">Reviewed by</div><div class="fw-semibold">${esc(r.reviewed_by || '—')}</div></div>
            <div class="col-md-4"><div class="text-muted">Reviewed at</div><div>${global.ValidationService.formatDateTimeDisplay(r.reviewed_at)}</div></div>
            <div class="col-md-4"><div class="text-muted">${r.status === 'Rejected' ? 'Rejection reason' : 'Approval remarks'}</div><div>${esc(r.rejection_reason || r.approval_remarks || '—')}</div></div>
          </div>
        </div>

        ${changes.length ? `
          <div class="enterprise-card p-3 mb-3" id="vrdChange">
            <div class="fw-bold mb-2">What changed</div>
            <ul class="mb-3">${changes.map(line => `<li>${esc(line)}</li>`).join('')}</ul>
            <div class="d-flex gap-2">
              <button type="button" class="btn btn-success btn-sm" id="vrdKeepBtn">Keep the plan</button>
              <button type="button" class="btn btn-outline-primary btn-sm" id="vrdPlanAgainBtn">Plan again</button>
            </div>
          </div>` : ''}

        ${waiting.length ? `
          <div class="alert alert-warning" id="vrdDriverChange">
            ${waiting.map(c => {
              const trip = global.StorageService.getById('jobs', c.job_id);
              const who = global.StorageService.getUserFullName(c.requester_user_id);
              return `<div>The driver asks to change a stop. <a href="#/trip-sheets/detail/${c.job_id}">${esc(trip ? (trip.trip_number || trip.job_number) : 'Open the trip')}</a>. Waiting for ${esc(who)} until ${esc(clockOf(c.escalate_at))}.</div>`;
            }).join('')}
          </div>` : ''}

        <div class="enterprise-card mb-3">
          <div class="p-3 border-bottom fw-bold">Tasks</div>
          <div class="table-responsive">
            <table class="table table-enterprise table-sm mb-0">
              <thead><tr><th>#</th><th>Place</th><th>Activity</th><th>What to do</th><th>Contact</th><th>Outcome</th><th>Remark</th></tr></thead>
              <tbody>
                ${tasks.length ? tasks.map((t, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td>${esc(global.StorageService.getLocationName(t.location_id))}${t.on_hold ? ' <span class="small text-warning-emphasis">On hold</span>' : ''}${t.cancelled_by_requester_at ? ' <span class="small text-danger">Cancelled by requester</span>' : ''}</td>
                    <td>${esc(RS.ACTIVITIES[t.activity] || t.instructions || '—')}</td>
                    <td>${esc(t.description || '—')}</td>
                    <td class="small">${esc(t.contact_name || '—')}${t.contact_phone ? '<br>' + esc(t.contact_phone) : ''}</td>
                    <td>${t.outcome ? esc(RS.OUTCOMES[t.outcome] || t.outcome) : '—'}</td>
                    <td class="small">${esc(t.outcome_remark || '—')}${t.outcome_photo ? `<div class="mt-1"><img src="${esc(t.outcome_photo)}" alt="Photo of this stop" class="r7-outcome-photo"></div>` : ''}</td>
                  </tr>
                `).join('') : `<tr><td colspan="7" class="text-muted">No tasks yet.</td></tr>`}
              </tbody>
            </table>
          </div>
          ${askedTasks ? `<div class="p-3 small border-top"><span class="fw-semibold">Asked stops:</span> ${askedTasks.map(t => esc(global.StorageService.getLocationName(t.location_id))).join(' → ')}</div>` : ''}
        </div>

        ${open ? `
          <div class="enterprise-card p-3 mb-3" id="vrdCanGo">
            <div class="fw-bold mb-2">Can go with</div>
            ${withGo.trips.length || withGo.requests.length ? `
              ${withGo.trips.map(t => `<div class="d-flex justify-content-between gap-2 border rounded p-2 mb-1"><div><div class="fw-semibold">${esc(t.text)}</div></div><button type="button" class="btn btn-sm btn-outline-primary vrd-join" data-job="${t.job_id}">Add to trip</button></div>`).join('')}
              ${withGo.requests.map(x => `<div class="border rounded p-2 mb-1 small">${esc(x.text)}</div>`).join('')}
            ` : '<div class="small text-muted">Nothing nearby in the same window.</div>'}
          </div>` : ''}

        <div class="enterprise-card p-3 mb-3">
          <div class="fw-bold mb-2">Timeline</div>
          <ul class="list-unstyled mb-0 small" id="vrdTimeline">
            ${timeline.length ? timeline.map(e => `<li class="py-1 border-bottom"><span class="text-muted me-2">${global.ValidationService.formatDateTimeDisplay(e.time)}</span>${esc(e.event)}</li>`).join('') : '<li class="text-muted">No events yet.</li>'}
          </ul>
        </div>

        ${job ? `
          <div class="enterprise-card p-4">
            <h6 class="fw-bold mb-3">Linked trip</h6>
            <div class="table-responsive">
              <table class="table table-enterprise table-sm mb-0">
                <thead><tr><th>Trip</th><th>Vehicle</th><th>Driver</th><th>Status</th><th></th></tr></thead>
                <tbody><tr>
                  <td class="fw-semibold">${esc(tripNo)}</td>
                  <td>${esc(job.vehicle_mode === 'outside' ? 'Outside' : global.StorageService.getVehicleFullLabel(job.vehicle_id))}</td>
                  <td>${esc(drv ? drv.full_name : (job.vehicle_mode === 'outside' ? 'Outside driver' : 'Unassigned'))}</td>
                  <td>${global.UI.statusBadge(job.status)}</td>
                  <td><a href="#/trip-sheets/detail/${job.id}" class="btn btn-sm btn-outline-primary">View trip</a></td>
                </tr></tbody>
              </table>
            </div>
          </div>` : ''}`;

      container.querySelector('#vrdApproveBtn')?.addEventListener('click', () => openApproveRequestModal(r, renderDetail));
      container.querySelector('#vrdRejectBtn')?.addEventListener('click', () => openRejectRequestModal(r, renderDetail));
      container.querySelector('#vrdKeepBtn')?.addEventListener('click', () => {
        const res = RS.keepPlan(r.id, RS.actorAdmin());
        if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
        global.UI.toast('Plan kept.');
        renderDetail();
      });
      container.querySelector('#vrdPlanAgainBtn')?.addEventListener('click', () => {
        const res = RS.planAgain(r.id, RS.actorAdmin());
        if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
        global.UI.toast('Back in the inbox to plan again.');
        renderDetail();
      });
      container.querySelector('#vrdAgainBtn')?.addEventListener('click', () => {
        const res = RS.requestAgainDraft(r.id, RS.actorAdmin());
        if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
        sessionStorage.setItem('r7RequestDraft', JSON.stringify(res.form));
        global.Router.navigate('/vehicle-requests/add');
      });
      container.querySelectorAll('.vrd-join').forEach(b => b.addEventListener('click', () => {
        const res = RS.addToTrip(r.id, b.dataset.job, RS.actorAdmin());
        if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
        global.UI.toast(`Added to the trip.${(res.warnings || []).length ? ' ' + res.warnings.join(' ') : ''}`);
        renderDetail();
      }));
      container.querySelector('#vrdCancelBtn')?.addEventListener('click', () => {
        global.UI.confirmDialog({
          title: `Cancel ${r.request_number}?`,
          message: inProgress
            ? 'The trip carries on. This stop is skipped and the driver is told.'
            : otherOpen.length
              ? `The trip carries on for the other requests. This stop leaves ${tripNo} and the driver is told.`
              : `The requester asked to cancel${job && !['Completed', 'Cancelled', 'On Trip'].includes(job.status) ? '; the linked trip ' + tripNo + ' is cancelled too and the driver is told' : ''}.`,
          confirmLabel: 'Cancel request',
          confirmClass: 'btn-danger',
          requireReason: true,
          onConfirm: reason => {
            const res = RS.cancelRequest(r.id, `The requester asked to cancel: ${reason}`, RS.actorAdmin());
            if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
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
