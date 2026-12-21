(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const esc = (v) => global.UI.esc(v);
  const crumbs = (label) => [{ label: 'Home', hash: '#/dashboard' }, { label: 'Settings' }, { label }];

  function adminLog(action, desc) { global.ActivityLogService.log('Settings', action, desc, 'settings', null, []); }

  // ---------------- Company & rules ----------------
  global.Router.register('/settings/company', ({ container }) => {
    const st = S().getSettings();
    const c = st.company || {};
    let logo = c.logo || null;
    container.innerHTML = `
      ${global.UI.pageHeader({ title: 'Company & rules', subtitle: 'Name and logo on the panel, printouts and emails, and the rules every screen uses.', breadcrumbs: crumbs('Company & rules') })}
      <div class="enterprise-card p-4">
        <div class="section-header-bar">Company</div>
        <div class="row g-3 mb-4">
          <div class="col-md-4"><label class="form-label fw-semibold" for="coName">Company name*</label><input id="coName" class="form-control" value="${esc(c.name || '')}"></div>
          <div class="col-md-4"><label class="form-label fw-semibold" for="coTag">Panel subtitle</label><input id="coTag" class="form-control" value="${esc(c.tagline || '')}"></div>
          <div class="col-md-4"><label class="form-label fw-semibold" for="coLogo">Logo</label><input type="file" id="coLogo" accept="image/*" class="form-control"><div class="form-text">${logo ? 'A logo is set.' : 'Shown in the menu and on printouts.'}</div></div>
          <div class="col-md-6"><label class="form-label fw-semibold" for="coAddr">Address</label><input id="coAddr" class="form-control" value="${esc(c.address || '')}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="coPhone">Phone</label><input id="coPhone" class="form-control" value="${esc(c.phone || '')}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="coEmail">Email</label><input id="coEmail" class="form-control" value="${esc(c.email || '')}"></div>
        </div>
        <div class="section-header-bar">Working hours and on-call shifts</div>
        <div class="row g-3 mb-4">
          <div class="col-md-3"><label class="form-label fw-semibold" for="wwStart">Working day from</label><input type="time" id="wwStart" class="form-control" value="${esc(st.working_window.start)}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="wwEnd">Working day to</label><input type="time" id="wwEnd" class="form-control" value="${esc(st.working_window.end)}"></div>
          <div class="col-md-6 small text-muted d-flex align-items-end">Vehicle utilisation is measured against this window.</div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ocDayS">Day on-call from</label><input type="time" id="ocDayS" class="form-control" value="${esc(st.oncall_shifts.Day.start)}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ocDayE">Day on-call to</label><input type="time" id="ocDayE" class="form-control" value="${esc(st.oncall_shifts.Day.end)}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ocNightS">Night on-call from</label><input type="time" id="ocNightS" class="form-control" value="${esc(st.oncall_shifts.Night.start)}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ocNightE">Night on-call to</label><input type="time" id="ocNightE" class="form-control" value="${esc(st.oncall_shifts.Night.end)}"></div>
        </div>
        <div class="section-header-bar">Rules</div>
        <div class="row g-3">
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruPlan">Planning window (days)</label><input type="number" min="1" max="31" id="ruPlan" class="form-control" value="${st.planning_days}"><div class="form-text">How far ahead Needs attention looks.</div></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruLate">Late start alert (minutes)</label><input type="number" min="5" id="ruLate" class="form-control" value="${st.late_start_minutes}"><div class="form-text">A run or trip not started this long after its time is flagged.</div></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruPunc">On time if within (minutes)</label><input type="number" min="0" id="ruPunc" class="form-control" value="${st.punctuality_tolerance}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruExp">Expiry reminder (days)</label><input type="number" min="1" id="ruExp" class="form-control" value="${st.expiry_reminder_days}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruSvcKm">Service due warning (km)</label><input type="number" min="0" id="ruSvcKm" class="form-control" value="${st.service_due_km}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruSvcDays">Service due warning (days)</label><input type="number" min="0" id="ruSvcDays" class="form-control" value="${st.service_due_days}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruNear">Nearby distance (km)</label><input type="number" step="0.1" id="ruNear" class="form-control" value="${st.nearby_km}"><div class="form-text">Trips within this distance can go together.</div><div id="ruNearErr" class="text-danger small mt-1 d-none"></div></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruAnswer">Driver-change answer time (min)</label><input type="number" id="ruAnswer" class="form-control" value="${st.change_answer_minutes}"><div class="form-text">How long a requester has to answer a driver's change.</div><div id="ruAnswerErr" class="text-danger small mt-1 d-none"></div></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruRadius">Arrival radius (m)</label><input type="number" id="ruRadius" class="form-control" value="${st.arrival_radius_m}"><div class="form-text">How close the driver must be before the app asks "Mark reached?".</div><div id="ruRadiusErr" class="text-danger small mt-1 d-none"></div></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="ruShare">Location sharing interval (s)</label><input type="number" id="ruShare" class="form-control" value="${st.location_interval_s}"><div class="form-text">How often the phone sends its position during a trip.</div><div id="ruShareErr" class="text-danger small mt-1 d-none"></div></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="ruNoRun" ${st.employees_on_no_run_check ? 'checked' : ''}><label class="form-check-label" for="ruNoRun">Show 'Employees on no run' in Needs attention</label></div><div class="form-text">Off by default. Staff runs work without names.</div></div>
        </div>
        <div class="d-flex justify-content-end pt-3 mt-3 border-top"><button type="button" id="coSave" class="btn btn-primary">Save</button></div>
      </div>`;
    container.querySelector('#coLogo').addEventListener('change', e => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 300000) { global.UI.toast('Choose a logo smaller than 300 KB.', 'danger'); return; }
      const r = new FileReader();
      r.onload = ev => { logo = ev.target.result; };
      r.readAsDataURL(f);
    });
    container.querySelector('#coSave').addEventListener('click', () => {
      const v = (id) => container.querySelector(id).value;
      if (!v('#coName').trim()) { global.UI.toast('Enter the company name.', 'danger'); return; }
      const rules = [
        ['#ruNear', '#ruNearErr', 'Nearby distance must be between 0.5 and 50 km.', (n) => n >= 0.5 && n <= 50],
        ['#ruAnswer', '#ruAnswerErr', 'Driver-change answer time must be a whole number from 1 to 180 minutes.', (n) => Number.isInteger(n) && n >= 1 && n <= 180],
        ['#ruRadius', '#ruRadiusErr', 'Arrival radius must be a whole number from 20 to 2000 m.', (n) => Number.isInteger(n) && n >= 20 && n <= 2000],
        ['#ruShare', '#ruShareErr', 'Location sharing interval must be a whole number from 10 to 600 seconds.', (n) => Number.isInteger(n) && n >= 10 && n <= 600]
      ];
      let rulesOk = true;
      const nums = {};
      rules.forEach(([input, errSel, msg, ok]) => {
        const err = container.querySelector(errSel);
        const n = Number(v(input));
        const good = v(input).trim() !== '' && ok(n);
        err.textContent = good ? '' : msg;
        err.classList.toggle('d-none', good);
        if (!good) rulesOk = false;
        nums[input] = n;
      });
      if (!rulesOk) return;
      S().saveSettings({
        company: { name: v('#coName').trim(), tagline: v('#coTag').trim(), address: v('#coAddr').trim(), phone: v('#coPhone').trim(), email: v('#coEmail').trim(), logo },
        working_window: { start: v('#wwStart'), end: v('#wwEnd') },
        oncall_shifts: { Day: { start: v('#ocDayS'), end: v('#ocDayE') }, Night: { start: v('#ocNightS'), end: v('#ocNightE') } },
        planning_days: Number(v('#ruPlan')) || 7, late_start_minutes: Number(v('#ruLate')) || 15, punctuality_tolerance: Number(v('#ruPunc')) || 0,
        expiry_reminder_days: Number(v('#ruExp')) || 30, service_due_km: Number(v('#ruSvcKm')) || 0, service_due_days: Number(v('#ruSvcDays')) || 0,
        nearby_km: nums['#ruNear'], change_answer_minutes: nums['#ruAnswer'], arrival_radius_m: nums['#ruRadius'], location_interval_s: nums['#ruShare'],
        employees_on_no_run_check: container.querySelector('#ruNoRun').checked
      });
      adminLog('Update', 'Updated company profile and rules');
      global.UI.toast('Saved.');
      global.Router.reload();
    });
  });

  // ---------------- Trip categories ----------------
  const FIELD_LABELS = {
    passenger_details: 'Passenger name, phone and number of passengers', flight_details: 'Flight number and time', hospital_details: 'Hospital: drop, pick-up or both',
    route: 'Route (staff transport)', material_details: 'Materials', quantity_details: 'Quantity and weight'
  };

  function openCategoryModal(cat, onDone) {
    const c = cat || { name: '', classification: 'Passenger', default_priority: 'Fixed', is_emergency: false, extra_fields: ['passenger_details'], status: 'Active' };
    const { modalEl, modal } = global.UI.showModal({
      title: cat ? `Edit ${cat.name}` : 'Add trip category',
      bodyHtml: `
        <div class="row g-3">
          <div class="col-12"><label class="form-label fw-semibold" for="tcName">Name*</label><input id="tcName" class="form-control" value="${esc(c.name)}"></div>
          <div class="col-6"><label class="form-label fw-semibold" for="tcClass">Vehicle class*</label><select id="tcClass" class="form-select">${['Passenger', 'Goods'].map(x => `<option ${c.classification === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
          <div class="col-6"><label class="form-label fw-semibold" for="tcPri">Priority</label><select id="tcPri" class="form-select">${[['Fixed', 'Fixed time'], ['Flexible', 'Flexible'], ['Emergency', 'Emergency']].map(([val, label]) => `<option value="${val}" ${(c.default_priority === val || (val === 'Fixed' && (c.default_priority === 'Normal' || !c.default_priority))) ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="tcEm" ${c.is_emergency || c.default_priority === 'Emergency' ? 'checked' : ''}><label class="form-check-label" for="tcEm">Can be requested as Emergency</label></div><div class="form-text">Department heads can then choose the Emergency priority for this category.</div></div>
          <div class="col-12"><label class="form-label fw-semibold">Details asked for this category</label>
            ${Object.entries(FIELD_LABELS).map(([k, l]) => `<div class="form-check"><input type="checkbox" class="form-check-input tc-f" id="tcf_${k}" value="${k}" ${(c.extra_fields || []).includes(k) ? 'checked' : ''}><label class="form-check-label" for="tcf_${k}">${esc(l)}</label></div>`).join('')}
          </div>
          <div class="col-md-4"><label class="form-label fw-semibold" for="tcSt">Status</label><select id="tcSt" class="form-select" ${c.is_protected ? 'disabled' : ''}>${['Active', 'Inactive'].map(x => `<option ${c.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        </div>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="tcSave" class="btn btn-primary">Save</button>`
    });
    modalEl.querySelector('#tcPri').addEventListener('change', () => { if (modalEl.querySelector('#tcPri').value === 'Emergency') modalEl.querySelector('#tcEm').checked = true; });
    modalEl.querySelector('#tcSave').addEventListener('click', () => {
      const name = modalEl.querySelector('#tcName').value.trim();
      if (!name) { global.UI.toast('Enter a name.', 'danger'); return; }
      if (S().peek('tripTypes').some(t => t.name.toLowerCase() === name.toLowerCase() && (!cat || t.id !== cat.id))) { global.UI.toast('A category with this name exists.', 'danger'); return; }
      const priority = modalEl.querySelector('#tcPri').value;
      const rec = { name, classification: modalEl.querySelector('#tcClass').value, default_priority: priority, is_emergency: priority === 'Emergency' || modalEl.querySelector('#tcEm').checked, extra_fields: [...modalEl.querySelectorAll('.tc-f:checked')].map(x => x.value), status: c.is_protected ? 'Active' : modalEl.querySelector('#tcSt').value };
      if (cat) S().update('tripTypes', cat.id, rec);
      else S().create('tripTypes', { ...rec, code: name.toUpperCase().replace(/[^A-Z]+/g, '_').slice(0, 14), is_protected: false }, 'TYP');
      adminLog(cat ? 'Update' : 'Create', `${cat ? 'Updated' : 'Added'} trip category ${name}`);
      modal.hide();
      global.UI.toast('Trip category saved.');
      onDone && onDone();
    });
  }

  global.Router.register('/settings/trip-categories', ({ container }) => {
    function render() {
      const cats = S().getAll('tripTypes');
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Trip categories', subtitle: 'The categories on the trip form and the request form in the app, and the details each one asks for.', breadcrumbs: crumbs('Trip categories'), actionsHtml: '<button type="button" id="tcAdd" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add category</button>' })}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Category</th><th>Vehicle class</th><th>Priority</th><th>Emergency</th><th>Details asked</th><th>Trips</th><th>Status</th><th></th></tr></thead>
          <tbody>${cats.map(c => `<tr>
            <td class="fw-semibold">${esc(c.name)}${c.is_protected ? ' <span class="small text-muted">(system)</span>' : ''}</td><td>${global.UI.statusBadge(c.classification)}</td><td>${global.UI.priorityBadge(c.default_priority)}</td><td>${c.is_emergency ? 'Yes' : 'No'}</td>
            <td class="small">${(c.extra_fields || []).map(f => esc((FIELD_LABELS[f] || f).split(' ')[0] + (f === 'flight_details' ? ' (flight)' : ''))).join(', ')}</td>
            <td class="tabular">${S().peek('jobs').filter(j => j.trip_type_id === c.id).length}</td><td>${global.UI.statusBadge(c.status)}</td>
            <td class="text-end"><button type="button" class="btn btn-sm btn-outline-primary tc-edit" data-id="${c.id}">Edit</button></td></tr>`).join('')}</tbody>
        </table></div></div>`;
      container.querySelector('#tcAdd').addEventListener('click', () => openCategoryModal(null, render));
      container.querySelectorAll('.tc-edit').forEach(b => b.addEventListener('click', () => openCategoryModal(S().getById('tripTypes', b.dataset.id), render)));
    }
    render();
  });

  // ---------------- Lists & types ----------------
  const LISTS = [
    ['materials', 'Materials', 'Shown on goods trips and goods requests.'],
    ['units', 'Units', 'Units for material quantity.'],
    ['location_types', 'Location types', 'Work site, accommodation, airport, hospital, hotel, supplier and others. "Work site" locations are the sites used to group vehicles, drivers and reports.'],
    ['leave_types', 'Leave types', 'Shown when recording driver leave.']
  ];

  global.Router.register('/settings/masters', ({ container, query }) => {
    let tab = (query && query.get('tab')) || 'materials';
    function render() {
      const st = S().getSettings();
      let body = '';
      const list = LISTS.find(l => l[0] === tab);
      if (list) {
        const items = st[tab] || [];
        body = `<p class="small text-muted">${esc(list[2])}</p>
          <ul class="list-group mb-3" style="max-width:520px">${items.map((it, i) => `<li class="list-group-item d-flex justify-content-between align-items-center"><span>${esc(it)}</span><button type="button" class="btn btn-sm btn-outline-danger ls-rm" data-i="${i}" ${tab === 'location_types' && it === 'Work site' ? 'disabled title="Needed for sites"' : ''}>Remove</button></li>`).join('')}</ul>
          <div class="input-group" style="max-width:520px"><input type="text" id="lsNew" class="form-control" placeholder="Add a new value"><button type="button" id="lsAdd" class="btn btn-primary">Add</button></div>`;
      } else if (tab === 'breaks') {
        const active = st.break_types || [];
        const inactive = st.break_types_inactive || [];
        body = `<p class="small text-muted">Breaks a driver can start. Renaming a type does not change breaks already recorded. At least one type stays active.</p>
          <ul class="list-group mb-3" style="max-width:560px">${active.map((name, i) => `<li class="list-group-item d-flex gap-2 align-items-center">
            <input type="text" class="form-control form-control-sm br-name" data-i="${i}" value="${esc(name)}" aria-label="Break type">
            <button type="button" class="btn btn-sm btn-outline-secondary br-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
            <button type="button" class="btn btn-sm btn-outline-secondary br-down" data-i="${i}" ${i === active.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
            <button type="button" class="btn btn-sm btn-outline-danger br-off" data-i="${i}">Deactivate</button>
          </li>`).join('')}</ul>
          <div id="brErr" class="text-danger small mb-2 d-none"></div>
          <button type="button" id="brSave" class="btn btn-primary btn-sm mb-3">Save names</button>
          <div class="input-group mb-3" style="max-width:560px"><input type="text" id="brNew" class="form-control" placeholder="New break type"><button type="button" id="brAdd" class="btn btn-outline-primary">Add</button></div>
          ${inactive.length ? `<div class="small fw-semibold mb-1">Inactive</div><ul class="list-group" style="max-width:560px">${inactive.map((name, i) => `<li class="list-group-item d-flex justify-content-between align-items-center"><span>${esc(name)}</span><button type="button" class="btn btn-sm btn-outline-success br-on" data-i="${i}">Activate</button></li>`).join('')}</ul>` : ''}`;
      } else if (tab === 'vehicle_types') {
        const types = S().getAll('vehicleTypes');
        const useOf = (id) => {
          const n = (col) => S().peek(col).filter(r => r.vehicle_type_id === id).length;
          const vehicles = n('vehicles');
          return { vehicles, total: vehicles + n('vehicleRequests') + n('jobs') + n('outsideBookings') };
        };
        body = `<p class="small text-muted">Class and whether the type is for outside vehicles only. A type used by a company vehicle cannot be outside only. A type that is already used can only be deactivated.</p>
          <div id="vtErr" class="text-danger small mb-2 d-none"></div>
          <div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>Type</th><th>Class</th><th>Outside only</th><th>Status</th><th>Used</th><th></th></tr></thead><tbody>
          ${types.map(t => {
            const use = useOf(t.id);
            return `<tr data-vt="${t.id}"><td class="fw-semibold">${esc(t.name)}</td>
              <td><select class="form-select form-select-sm vt-class">${[['Passenger', 'Passenger'], ['Goods', 'Goods'], ['', '—']].map(([v, l]) => `<option value="${v}" ${(t.vehicle_class || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
              <td><div class="form-check form-switch"><input type="checkbox" class="form-check-input vt-out" ${t.outside_only ? 'checked' : ''} ${use.vehicles ? 'disabled' : ''} aria-label="Outside only"></div>${use.vehicles ? '<div class="small text-muted">Used by a company vehicle</div>' : ''}</td>
              <td><select class="form-select form-select-sm vt-st">${['Active', 'Inactive'].map(s => `<option ${t.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
              <td class="tabular">${use.total}</td>
              <td>${use.total ? '' : `<button type="button" class="btn btn-sm btn-outline-danger vt-del" data-id="${t.id}">Delete</button>`}</td></tr>`;
          }).join('')}
          </tbody></table></div>
          <button type="button" id="vtSave" class="btn btn-primary btn-sm mb-3">Save vehicle types</button>
          <div class="row g-2 align-items-end" style="max-width:720px">
            <div class="col-md-4"><label class="form-label small" for="vtName">New type</label><input id="vtName" class="form-control form-control-sm"></div>
            <div class="col-md-3"><label class="form-label small" for="vtClass">Class</label><select id="vtClass" class="form-select form-select-sm"><option value="Passenger">Passenger</option><option value="Goods">Goods</option><option value="">—</option></select></div>
            <div class="col-md-3"><div class="form-check mt-4"><input type="checkbox" class="form-check-input" id="vtOut"><label class="form-check-label" for="vtOut">Outside only</label></div></div>
            <div class="col-md-2"><button type="button" id="vtAdd" class="btn btn-sm btn-outline-primary w-100">Add</button></div>
          </div>`;
      } else if (tab === 'driver_types') {
        body = `<p class="small text-muted">Driver types decide how a driver is offered for trips. Part-time (production) drivers are shown as "In production" outside their runs and are suggested last.</p>
          <div class="table-responsive"><table class="table table-sm"><thead><tr><th>Type</th><th>What it means</th><th>Default duty hours</th><th>Drivers</th></tr></thead><tbody>
          ${(st.driver_types || []).map(t => `<tr><td class="fw-semibold">${esc(t.name)}</td><td class="small">${esc(t.description)}</td><td class="tabular">${esc(t.default_start)}–${esc(t.default_end)}</td><td>${S().peek('driverProfiles').filter(d => d.driver_type === t.name).length}</td></tr>`).join('')}
          </tbody></table></div>`;
      } else if (tab === 'documents') {
        const dts = S().getAll('documentTypes');
        body = `<p class="small text-muted">Documents kept for vehicles and drivers. When a document that blocks expires, the vehicle or driver is no longer offered for duties.</p>
          <div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>Document</th><th>For</th><th>Required</th><th>Blocks when expired</th><th>Reminder (days before)</th><th>Status</th></tr></thead><tbody>
          ${dts.map(t => `<tr data-id="${t.id}"><td class="fw-semibold">${esc(t.name)}<div class="small text-muted">${esc(t.description || '')}</div></td><td>${esc(t.applies_to)}</td>
            <td><input type="checkbox" class="form-check-input dt-req" ${t.required ? 'checked' : ''} aria-label="Required"></td><td><input type="checkbox" class="form-check-input dt-block" ${t.blocks_when_expired ? 'checked' : ''} aria-label="Blocks"></td>
            <td><input type="number" min="1" class="form-control form-control-sm dt-rem" style="width:90px" value="${t.reminder_days}"></td><td><select class="form-select form-select-sm dt-st" style="width:110px">${['Active', 'Inactive'].map(x => `<option ${t.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td></tr>`).join('')}
          </tbody></table></div>
          <div class="row g-2 align-items-end mb-3" style="max-width:720px"><div class="col-md-5"><input id="dtName" class="form-control form-control-sm" placeholder="New document type, e.g. Trade licence"></div><div class="col-md-3"><select id="dtFor" class="form-select form-select-sm"><option>Vehicle</option><option>Driver</option></select></div><div class="col-md-2"><button type="button" id="dtAdd" class="btn btn-sm btn-outline-primary w-100">Add</button></div></div>
          <button type="button" id="dtSave" class="btn btn-primary btn-sm">Save document types</button>`;
      }
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Lists & types', subtitle: 'The choices offered across the panel and the apps. Changes need no software update.', breadcrumbs: crumbs('Lists & types') })}
        <div class="row g-3">
          <div class="col-md-3"><div class="list-group">
            ${[...LISTS.map(l => [l[0], l[1]]), ['breaks', 'Break types'], ['vehicle_types', 'Vehicle types'], ['driver_types', 'Driver types'], ['documents', 'Document types']].map(([k, l]) => `<button type="button" class="list-group-item list-group-item-action ${tab === k ? 'active' : ''}" data-tab="${k}">${esc(l)}</button>`).join('')}
          </div></div>
          <div class="col-md-9"><div class="enterprise-card p-3">${body}</div></div>
        </div>`;
      container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
      if (list) {
        container.querySelectorAll('.ls-rm').forEach(b => b.addEventListener('click', () => {
          const items = [...(S().getSettings()[tab] || [])];
          items.splice(Number(b.dataset.i), 1);
          S().saveSettings({ [tab]: items });
          adminLog('Update', `${list[1]}: removed a value`);
          render();
        }));
        container.querySelector('#lsAdd').addEventListener('click', () => {
          const v = container.querySelector('#lsNew').value.trim();
          if (!v) return;
          const items = [...(S().getSettings()[tab] || [])];
          if (items.some(x => x.toLowerCase() === v.toLowerCase())) { global.UI.toast('That value is already in the list.', 'warning'); return; }
          items.splice(Math.max(0, items.length - (items.includes('Other') ? 1 : 0)), 0, v);
          S().saveSettings({ [tab]: items });
          adminLog('Update', `${list[1]}: added ${v}`);
          global.UI.toast(`${v} added.`);
          render();
        });
      }
      container.querySelector('#dtAdd')?.addEventListener('click', () => {
        const n = container.querySelector('#dtName').value.trim();
        if (!n) return;
        S().create('documentTypes', { name: n, applies_to: container.querySelector('#dtFor').value, description: '', required: false, blocks_when_expired: false, reminder_days: 30, status: 'Active' }, 'DT');
        adminLog('Create', `Document type ${n}`);
        render();
      });
      const breakNames = () => [...container.querySelectorAll('.br-name')].map(el => el.value.trim());
      const saveBreaks = (active, inactive, note) => {
        S().saveSettings({ break_types: active, break_types_inactive: inactive });
        adminLog('Update', note);
        render();
      };
      container.querySelector('#brAdd')?.addEventListener('click', () => {
        const name = container.querySelector('#brNew').value.trim();
        const err = container.querySelector('#brErr');
        const active = S().getSettings().break_types || [];
        const inactive = S().getSettings().break_types_inactive || [];
        if (!name) { err.textContent = 'Enter a name.'; err.classList.remove('d-none'); return; }
        if ([...active, ...inactive].some(x => x.toLowerCase() === name.toLowerCase())) { err.textContent = 'That break type is already in the list.'; err.classList.remove('d-none'); return; }
        saveBreaks([...active, name], inactive, `Break types: added ${name}`);
        global.UI.toast(`${name} added.`);
      });
      container.querySelector('#brSave')?.addEventListener('click', () => {
        const next = breakNames();
        const err = container.querySelector('#brErr');
        if (next.some(n => !n)) { err.textContent = 'Enter a name for every break type.'; err.classList.remove('d-none'); return; }
        const lower = next.map(n => n.toLowerCase());
        if (new Set(lower).size !== lower.length) { err.textContent = 'Two break types cannot share a name.'; err.classList.remove('d-none'); return; }
        const inactive = S().getSettings().break_types_inactive || [];
        if (next.some(n => inactive.some(x => x.toLowerCase() === n.toLowerCase()))) { err.textContent = 'That name is already an inactive break type.'; err.classList.remove('d-none'); return; }
        saveBreaks(next, inactive, 'Break types: renamed');
        global.UI.toast('Break types saved. Breaks already recorded keep their old name.');
      });
      container.querySelectorAll('.br-off').forEach(b => b.addEventListener('click', () => {
        const active = breakNames();
        const err = container.querySelector('#brErr');
        if (active.length <= 1) { err.textContent = 'At least one break type stays active.'; err.classList.remove('d-none'); return; }
        const i = Number(b.dataset.i);
        const name = active[i];
        const inactive = [...(S().getSettings().break_types_inactive || [])];
        if (!inactive.some(x => x.toLowerCase() === name.toLowerCase())) inactive.push(name);
        saveBreaks(active.filter((_, idx) => idx !== i), inactive, `Break types: deactivated ${name}`);
      }));
      container.querySelectorAll('.br-on').forEach(b => b.addEventListener('click', () => {
        const inactive = [...(S().getSettings().break_types_inactive || [])];
        const name = inactive.splice(Number(b.dataset.i), 1)[0];
        const active = [...(S().getSettings().break_types || [])];
        if (!active.some(x => x.toLowerCase() === name.toLowerCase())) active.push(name);
        saveBreaks(active, inactive, `Break types: activated ${name}`);
      }));
      const moveBreak = (i, dir) => {
        const active = [...(S().getSettings().break_types || [])];
        const j = i + dir;
        if (j < 0 || j >= active.length) return;
        const tmp = active[i]; active[i] = active[j]; active[j] = tmp;
        saveBreaks(active, S().getSettings().break_types_inactive || [], 'Break types: reordered');
      };
      container.querySelectorAll('.br-up').forEach(b => b.addEventListener('click', () => moveBreak(Number(b.dataset.i), -1)));
      container.querySelectorAll('.br-down').forEach(b => b.addEventListener('click', () => moveBreak(Number(b.dataset.i), 1)));
      const typeUse = (id) => {
        const n = (col) => S().peek(col).filter(r => r.vehicle_type_id === id).length;
        const vehicles = n('vehicles');
        return { vehicles, total: vehicles + n('vehicleRequests') + n('jobs') + n('outsideBookings') };
      };
      container.querySelector('#vtSave')?.addEventListener('click', () => {
        const rows = [...container.querySelectorAll('tr[data-vt]')];
        const err = container.querySelector('#vtErr');
        const blocked = rows.find(tr => tr.querySelector('.vt-out').checked && typeUse(tr.dataset.vt).vehicles);
        if (blocked) {
          const name = S().getById('vehicleTypes', blocked.dataset.vt).name;
          err.textContent = `${name} is used by a company vehicle, so it cannot be outside only.`;
          err.classList.remove('d-none');
          return;
        }
        S().batch(() => rows.forEach(tr => {
          const cls = tr.querySelector('.vt-class').value;
          S().update('vehicleTypes', tr.dataset.vt, { vehicle_class: cls || null, outside_only: tr.querySelector('.vt-out').checked, status: tr.querySelector('.vt-st').value });
        }));
        adminLog('Update', 'Updated vehicle types');
        global.UI.toast('Vehicle types saved.');
        render();
      });
      container.querySelector('#vtAdd')?.addEventListener('click', () => {
        const name = container.querySelector('#vtName').value.trim();
        const err = container.querySelector('#vtErr');
        if (!name) { err.textContent = 'Enter a name.'; err.classList.remove('d-none'); return; }
        if (S().peek('vehicleTypes').some(t => t.name.toLowerCase() === name.toLowerCase())) { err.textContent = 'That vehicle type already exists.'; err.classList.remove('d-none'); return; }
        const cls = container.querySelector('#vtClass').value;
        S().create('vehicleTypes', { name, vehicle_class: cls || null, outside_only: container.querySelector('#vtOut').checked, status: 'Active' }, 'VT');
        adminLog('Create', `Vehicle type ${name}`);
        global.UI.toast(`${name} added.`);
        render();
      });
      container.querySelectorAll('.vt-del').forEach(b => b.addEventListener('click', () => {
        const t = S().getById('vehicleTypes', b.dataset.id);
        const use = typeUse(b.dataset.id);
        if (use.total) { global.UI.toast(`${t.name} is in use. Deactivate it instead.`, 'warning'); return; }
        S().remove('vehicleTypes', t.id);
        adminLog('Delete', `Deleted vehicle type ${t.name}`);
        global.UI.toast(`${t.name} deleted.`);
        render();
      }));
      container.querySelector('#dtSave')?.addEventListener('click', () => {
        S().batch(() => container.querySelectorAll('tr[data-id]').forEach(tr => {
          S().update('documentTypes', tr.dataset.id, { required: tr.querySelector('.dt-req').checked, blocks_when_expired: tr.querySelector('.dt-block').checked, reminder_days: Number(tr.querySelector('.dt-rem').value) || 30, status: tr.querySelector('.dt-st').value });
        }));
        adminLog('Update', 'Updated document types');
        global.UI.toast('Document types saved.');
        render();
      });
    }
    render();
  });

  // ---------------- Roles & permissions ----------------
  // v1.1: rows and wording as spec 3 (three new rows); the Department Head column comes from rolePermissions (RP-DH).
  const PERMS = [
    ['create_trips', 'Create and assign trips (any department or General)'], ['approve_requests', 'Approve and plan requests'], ['release_drivers', 'Release part-time drivers from production'],
    ['request_vehicle', 'Request a vehicle (own department)'], ['request_any_department', 'Request for any department'],
    ['arrange_outside', 'Arrange outside vehicles (a department head arranging for its own request needs the production manager\'s approval first)'],
    ['view_fleet_board', 'See the fleet board (view only for department heads and management; the dispatch calendar is in the web panel)'],
    ['view_live_map', 'See the live map (department heads always see their own trips)'], ['view_daily_chart', 'See the daily transport chart'], ['view_reports', 'See reports'],
    ['own_transport', 'Staff transport (own pick-up times)'], ['driver_functions', 'Driver functions'],
    ['report_issues', 'Report vehicle issues']
  ];
  global.Router.register('/settings/roles', ({ container }) => {
    // Spec 3: the four app roles only. Employees have no login; their row stays in the data (own_transport keeps them on
    // staff transport in the user form) but is not shown, so Save never touches it.
    const roleOrder = ['Production Manager', 'Department Head', 'Driver', 'Management'];
    const rp = roleOrder.map(role => S().getAll('rolePermissions').find(r => r.role === role)).filter(Boolean);
    container.innerHTML = `
      ${global.UI.pageHeader({ title: 'Roles & permissions', subtitle: 'What each app role can do. Administrators use this web panel and can do everything.', breadcrumbs: crumbs('Roles & permissions') })}
      <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
        <thead><tr><th>Permission</th><th class="text-center">Administrator</th>${rp.map(r => `<th class="text-center">${esc(r.role)}</th>`).join('')}</tr></thead>
        <tbody>${PERMS.map(([k, l]) => `<tr><td>${esc(l)}</td><td class="text-center"><i class="bi bi-check-lg text-success" title="Always"></i></td>${rp.map(r => `<td class="text-center"><input type="checkbox" class="form-check-input rp-chk" data-role="${r.id}" data-perm="${k}" ${r.permissions[k] ? 'checked' : ''} aria-label="${esc(r.role)}: ${esc(l)}"></td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <div class="p-3 border-top d-flex justify-content-between align-items-center gap-3"><div class="small text-muted">Department heads see and act on their own department only. Approving a driver's change is not a permission. These two rows, "Request a vehicle" and "Staff transport", also set the Transportation section of the user form: they appear only for roles ticked here, and a user can request a vehicle only when it is also switched on in their user record.</div><button type="button" id="rpSave" class="btn btn-primary text-nowrap">Save permissions</button></div></div>`;
    container.querySelector('#rpSave').addEventListener('click', () => {
      S().batch(() => rp.forEach(r => {
        const perms = { ...r.permissions };
        container.querySelectorAll(`.rp-chk[data-role="${r.id}"]`).forEach(c => { perms[c.dataset.perm] = c.checked; });
        S().update('rolePermissions', r.id, { permissions: perms });
      }));
      adminLog('Update', 'Updated role permissions');
      global.UI.toast('Permissions saved.');
    });
  });

  // ---------------- Notification templates ----------------
  global.Router.register('/settings/notifications', ({ container }) => {
    const tpl = S().getAll('notificationTemplates');
    container.innerHTML = `
      ${global.UI.pageHeader({ title: 'Notification templates', subtitle: 'Push and email messages the system sends, who gets them and the wording. Words in {braces} are filled in automatically.', breadcrumbs: crumbs('Notification templates'), actionsHtml: '<a href="#/notifications?tab=log" class="btn btn-outline-secondary btn-sm">Delivery log</a>' })}
      <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
        <thead><tr><th>Message</th><th>Sent to</th><th>Push</th><th>Email</th><th style="min-width:340px">Text</th><th>On</th></tr></thead>
        <tbody>${tpl.map(t => `<tr data-id="${t.id}"><td class="fw-semibold">${esc(t.name)}</td><td class="small">${esc(t.recipients)}</td>
          <td><input type="checkbox" class="form-check-input nt-push" ${t.channels.includes('Push') ? 'checked' : ''} aria-label="Push"></td><td><input type="checkbox" class="form-check-input nt-email" ${t.channels.includes('Email') ? 'checked' : ''} aria-label="Email"></td>
          <td><input type="text" class="form-control form-control-sm nt-text" value="${esc(t.text)}"></td><td><div class="form-check form-switch"><input type="checkbox" class="form-check-input nt-on" ${t.active !== false ? 'checked' : ''} aria-label="Active"></div></td></tr>`).join('')}</tbody>
      </table></div><div class="p-3 border-top text-end"><button type="button" id="ntSave" class="btn btn-primary">Save templates</button></div></div>`;
    container.querySelector('#ntSave').addEventListener('click', () => {
      S().batch(() => container.querySelectorAll('tr[data-id]').forEach(tr => {
        const ch = [];
        if (tr.querySelector('.nt-push').checked) ch.push('Push');
        if (tr.querySelector('.nt-email').checked) ch.push('Email');
        S().update('notificationTemplates', tr.dataset.id, { channels: ch, text: tr.querySelector('.nt-text').value, active: tr.querySelector('.nt-on').checked });
      }));
      adminLog('Update', 'Updated notification templates');
      global.UI.toast('Templates saved.');
    });
  });

  // ---------------- Scheduled reports ----------------
  const REPORTS = ['Vehicle utilisation', 'Punctuality', 'Trips by category', 'Driver activity', 'Trip register', 'On-call call-outs'];
  global.Router.register('/settings/scheduled-reports', ({ container }) => {
    function render() {
      const list = S().getSettings().scheduled_reports || [];
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Scheduled reports', subtitle: 'Reports emailed automatically, for example the weekly utilisation summary to management.', breadcrumbs: crumbs('Scheduled reports'), actionsHtml: '<button type="button" id="srAdd" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add schedule</button>' })}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Name</th><th>Report</th><th>When</th><th>To</th><th>Format</th><th>Active</th><th></th></tr></thead>
          <tbody>${list.length ? list.map(r => `<tr><td class="fw-semibold">${esc(r.name)}</td><td>${esc(r.report)}</td><td>${esc(r.frequency)}${r.day ? ', ' + esc(r.day) : ''} at ${esc(r.time)}</td><td class="small">${esc(r.recipients)}</td><td>${esc(r.format)}</td><td>${global.UI.statusBadge(r.active ? 'Active' : 'Inactive')}</td>
            <td class="text-end"><div class="btn-group btn-group-sm"><button type="button" class="btn btn-outline-secondary sr-send" data-id="${r.id}">Send now</button><button type="button" class="btn btn-outline-primary sr-edit" data-id="${r.id}">Edit</button></div></td></tr>`).join('') : `<tr><td colspan="7">${global.UI.emptyState('No scheduled reports.')}</td></tr>`}</tbody>
        </table></div></div>`;
      const open = (rec) => {
        const r = rec || { name: '', report: REPORTS[0], frequency: 'Weekly', day: 'Monday', time: '08:00', recipients: '', format: 'PDF', active: true };
        const { modalEl, modal } = global.UI.showModal({
          title: rec ? 'Edit schedule' : 'Add schedule',
          bodyHtml: `<div class="row g-2">
            <div class="col-12"><label class="form-label fw-semibold" for="srName">Name*</label><input id="srName" class="form-control" value="${esc(r.name)}"></div>
            <div class="col-6"><label class="form-label fw-semibold" for="srRep">Report</label><select id="srRep" class="form-select">${REPORTS.map(x => `<option ${r.report === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
            <div class="col-6"><label class="form-label fw-semibold" for="srFreq">How often</label><select id="srFreq" class="form-select">${['Daily', 'Weekly', 'Monthly'].map(x => `<option ${r.frequency === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
            <div class="col-6"><label class="form-label fw-semibold" for="srDay">Day</label><input id="srDay" class="form-control" value="${esc(r.day)}" placeholder="e.g. Monday or 1st of month"></div>
            <div class="col-6"><label class="form-label fw-semibold" for="srTime">Time</label><input type="time" id="srTime" class="form-control" value="${esc(r.time)}"></div>
            <div class="col-8"><label class="form-label fw-semibold" for="srTo">Send to*</label><input id="srTo" class="form-control" value="${esc(r.recipients)}" placeholder="Names or emails"></div>
            <div class="col-4"><label class="form-label fw-semibold" for="srFmt">Format</label><select id="srFmt" class="form-select">${['PDF', 'Excel'].map(x => `<option ${r.format === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
            <div class="col-12"><div class="form-check form-switch"><input type="checkbox" class="form-check-input" id="srOn" ${r.active ? 'checked' : ''}><label class="form-check-label" for="srOn">Active</label></div></div>
          </div>`,
          footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="srSave" class="btn btn-primary">Save</button>`
        });
        modalEl.querySelector('#srSave').addEventListener('click', () => {
          const v = (id) => modalEl.querySelector(id).value.trim();
          if (!v('#srName') || !v('#srTo')) { global.UI.toast('Enter a name and who receives it.', 'danger'); return; }
          const item = { id: rec ? rec.id : `SR-${Date.now()}`, name: v('#srName'), report: v('#srRep'), frequency: v('#srFreq'), day: v('#srDay'), time: v('#srTime'), recipients: v('#srTo'), format: v('#srFmt'), active: modalEl.querySelector('#srOn').checked };
          const all = (S().getSettings().scheduled_reports || []).filter(x => x.id !== item.id);
          S().saveSettings({ scheduled_reports: [...all, item] });
          adminLog(rec ? 'Update' : 'Create', `Scheduled report ${item.name}`);
          modal.hide();
          render();
        });
      };
      container.querySelector('#srAdd').addEventListener('click', () => open(null));
      container.querySelectorAll('.sr-edit').forEach(b => b.addEventListener('click', () => open(list.find(x => x.id === b.dataset.id))));
      container.querySelectorAll('.sr-send').forEach(b => b.addEventListener('click', () => {
        const r = list.find(x => x.id === b.dataset.id);
        global.OpsService.notifyEvent('weekly_summary', { label: r.recipients }, r.name, `${r.report} report (${r.format}) sent.`);
        global.UI.toast(`${r.name} sent to ${r.recipients}.`);
      }));
    }
    render();
  });
})(window);
