(function (global) {
  'use strict';

  const VEHICLE_CLASSES = ['Passenger', 'Goods'];

  function repairedSentence(iss) {
    const res = (iss && iss.resolution) || {};
    const action = String(res.action || '—').replace(/\.+$/, '');
    const who = res.closed_by || '—';
    const day = String(res.resolved_at || '').slice(0, 10);
    let when = '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      const d = new Date(day + 'T00:00:00');
      const wd = d.toLocaleDateString('en-GB', { weekday: 'short' });
      const rest = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      when = `${wd} ${rest}`;
    }
    return `Repaired: ${action}, ${who}, ${when}`;
  }

  function companyTypes() {
    return (global.StorageService.peek('vehicleTypes') || []).filter(t => t && t.active !== false);
  }
  function typeChoices(vehicle) {
    const cls = (vehicle && vehicle.vehicle_class) || 'Passenger';
    const currentId = vehicle && vehicle.vehicle_type_id;
    const currentName = vehicle && vehicle.vehicle_type;
    return (global.StorageService.peek('vehicleTypes') || []).filter(t => {
      const current = (currentId && t.id === currentId) || (!currentId && currentName && t.name === currentName);
      if (current) return true;
      if (t.active === false || t.outside_only) return false;
      return !t.vehicle_class || t.vehicle_class === cls;
    });
  }
  function typeOptionsHtml(vehicle) {
    const choices = typeChoices(vehicle);
    const selected = vehicle && vehicle.vehicle_type_id && choices.some(t => t.id === vehicle.vehicle_type_id)
      ? vehicle.vehicle_type_id
      : ((choices.find(t => t.name === (vehicle && vehicle.vehicle_type)) || choices[0] || {}).id || '');
    return choices.map(t => `<option value="${t.id}" ${t.id === selected ? 'selected' : ''}>${global.UI.esc(t.name)}</option>`).join('');
  }
  function typeFilterNames() {
    const names = new Set(companyTypes().filter(t => !t.outside_only).map(t => t.name));
    (global.StorageService.peek('vehicles') || []).forEach(v => { if (v.vehicle_type) names.add(v.vehicle_type); });
    return [...names].sort();
  }
  const FUEL_TYPES = ['Petrol', 'Diesel', 'Electric', 'Hybrid', 'CNG', 'LPG', 'Hydrogen', 'Other'];
  const TRANSMISSIONS = ['Manual', 'Automatic'];
  const VEHICLE_STATUSES = ['Active', 'Inactive', 'Under Maintenance', 'Out of Service', 'Retired', 'Insurance Expired', 'Registration Expired', 'Other'];

  function getNextVehicleExpiry(vehicleId) {
    const docs = global.StorageService.getAll('vehicleDocuments')
      .filter(d => d.owner_type === 'Vehicle' && d.owner_id === vehicleId && d.is_current && d.expiry_date)
      .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
    return docs[0] || null;
  }

  function openChangeVehicleStatusModal(veh, onDone) {
    const bodyHtml = `
      <div class="mb-3">
        <label class="form-label fw-semibold">Current status</label>
        <div>${global.UI.statusBadge(veh.status)}</div>
      </div>
      <div class="mb-3">
        <label class="form-label fw-semibold">New status*</label>
        <select id="vehNewStatus" class="form-select">
          ${VEHICLE_STATUSES.map(s => `<option value="${s}" ${veh.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="mb-3 ${veh.status === 'Under Maintenance' ? '' : 'd-none'}" id="vehUntilWrap">
        <label class="form-label fw-semibold" for="vehUntilInp">Expected back on</label>
        <input type="date" id="vehUntilInp" class="form-control" value="${global.UI.esc(veh.maintenance_until || global.ValidationService.addDaysToDate(global.StorageService.getRefDate(), 1))}">
        <div class="form-text">Runs and trips on this vehicle in the meantime need a replacement; the next screen lists them.</div>
      </div>
      <div class="mb-3 ${['Other', 'Under Maintenance'].includes(veh.status) ? '' : 'd-none'}" id="vehOtherReasonWrap">
        <label class="form-label fw-semibold">Reason</label>
        <input type="text" id="vehOtherReasonInp" class="form-control" value="${global.UI.esc(veh.other_reason)}" placeholder="Enter reason...">
      </div>
    `;
    const { modalEl, modal } = global.UI.showModal({
      title: `Change vehicle status — ${veh.registration_number}`,
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
        <button type="button" id="vehStatusSaveBtn" class="btn btn-primary">Confirm change</button>
      `
    });
    const sel = modalEl.querySelector('#vehNewStatus');
    const wrap = modalEl.querySelector('#vehOtherReasonWrap');
    sel.addEventListener('change', () => {
      wrap.classList.toggle('d-none', !['Other', 'Under Maintenance'].includes(sel.value));
      modalEl.querySelector('#vehUntilWrap').classList.toggle('d-none', sel.value !== 'Under Maintenance');
    });

    modalEl.querySelector('#vehStatusSaveBtn').addEventListener('click', () => {
      const next = sel.value;
      const reason = modalEl.querySelector('#vehOtherReasonInp').value.trim();
      if (next === 'Other' && !reason) {
        global.UI.toast('Please enter a reason for "Other" status.', 'danger');
        return;
      }
      const until = next === 'Under Maintenance' ? modalEl.querySelector('#vehUntilInp').value : null;
      global.StorageService.update('vehicles', veh.id, { status: next, other_reason: ['Other', 'Under Maintenance'].includes(next) ? reason : '', maintenance_until: until });
      if (veh.status === 'Under Maintenance' && next === 'Active') global.OpsService.endVehicleReplacements(veh.id);
      global.ActivityLogService.log('Vehicles', 'Update', `Changed ${veh.registration_number} status to ${next}`, 'vehicle', veh.id, [
        { field: 'Status', previous: veh.status, updated: next },
        ...(reason ? [{ field: 'Reason', previous: '—', updated: reason }] : [])
      ]);
      modal.hide();
      global.AppUI.refreshTopbarBadges();
      if (['Under Maintenance', 'Out of Service', 'Other'].includes(next)) {
        global.UI.toast(`Status set to ${next}. Choose replacements for its runs and trips.`, 'warning');
        global.Router.navigate(`/vehicles/replace/${veh.id}?from=${global.StorageService.getRefDate()}${until ? `&to=${until}` : ''}`);
        return;
      }
      global.UI.toast(`Vehicle status updated to ${next}.`);
      if (onDone) onDone();
    });
  }

  // SCREEN 14: Vehicle List
  global.Router.register('/vehicles', ({ container, query }) => {
    let state = {
      query: '',
      type: 'All',
      vehicleClass: 'All',
      status: (query && query.get('status')) || 'All',
      licence: 'All',
      page: 1
    };

    function renderList() {
      const all = global.StorageService.withNewestFirst(global.StorageService.getAll('vehicles'));
      const filtered = all.filter(v => {
        if (state.type !== 'All' && v.vehicle_type !== state.type) return false;
        if (state.vehicleClass !== 'All' && (v.vehicle_class || 'Passenger') !== state.vehicleClass) return false;
        if (state.status !== 'All' && v.status !== state.status) return false;
        if (state.licence !== 'All' && v.licence_category !== state.licence) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${v.registration_number} ${v.make} ${v.model}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Vehicles',
          subtitle: 'Seats do not count the driver. A vehicle with expired registration or insurance, or in the workshop, is not offered for duties.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicles' }, { label: 'Vehicle list' }],
          actionsHtml: `
            <button type="button" id="exportVehBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/vehicles/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add vehicle</a>
          `
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="vehSearch" class="form-control form-control-sm" placeholder="Registration, make or model" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Vehicle class</label>
              <select id="vehClassFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                ${VEHICLE_CLASSES.map(c => `<option value="${c}" ${state.vehicleClass === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Vehicle type</label>
              <select id="vehTypeFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                ${typeFilterNames().map(t => `<option value="${global.UI.esc(t)}" ${state.type === t ? 'selected' : ''}>${global.UI.esc(t)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Status</label>
              <select id="vehStatusFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                ${VEHICLE_STATUSES.map(s => `<option value="${s}" ${state.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Licence category</label>
              <select id="vehLicFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Light" ${state.licence === 'Light' ? 'selected' : ''}>Light</option>
                <option value="Heavy" ${state.licence === 'Heavy' ? 'selected' : ''}>Heavy</option>
              </select>
            </div>
            <div class="col-md-1">
              <button type="button" id="vehReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Registration</th>
                  <th>Make / Model</th>
                  <th>Class / Type</th>
                  <th>Seats</th>
                  <th>Licence cat.</th>
                  <th>Status</th>
                  <th>Issues / Motorability</th>
                  <th>Next expiry</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(v => {
                  const nextDoc = getNextVehicleExpiry(v.id);
                  const expInfo = nextDoc ? global.StorageService.getDocumentExpiryInfo(nextDoc) : null;
                  const mot = global.StorageService.getVehicleMotorability(v.id);
                  return `
                    <tr>
                      <td class="fw-semibold"><a href="#/vehicles/detail/${v.id}" class="text-decoration-none">${global.UI.esc(v.registration_number)}</a></td>
                      <td>${global.UI.esc(v.make)} ${global.UI.esc(v.model)}${v.load_capacity_kg ? `<div class="small text-muted">${v.load_capacity_kg.toLocaleString()} kg load</div>` : ''}</td>
                      <td>${global.UI.statusBadge(v.vehicle_class || 'Passenger')}<div class="small text-muted">${global.UI.esc(v.vehicle_type)}</div></td>
                      <td>${v.passenger_capacity}</td>
                      <td>${global.UI.esc(v.licence_category)}</td>
                      <td>${global.UI.statusBadge(v.status)}</td>
                      <td>
                        ${global.UI.statusBadge(mot.motorable ? 'Motorable' : 'Not Motorable')}
                        ${mot.openIssues.length ? `<div class="small mt-1"><a href="#/vehicle-issues?vehicleId=${v.id}" class="text-decoration-none ${mot.motorable ? 'text-warning' : 'text-danger fw-semibold'}">${mot.openIssues.length} open issue(s)</a></div>` : '<div class="small text-muted">0 open issues</div>'}
                      </td>
                      <td>
                        ${nextDoc ? `<span>${global.ValidationService.formatDateDisplay(nextDoc.expiry_date)}</span>
                          <div class="small ${expInfo.daysLeft < 0 ? 'text-danger' : expInfo.daysLeft <= 30 ? 'text-warning' : 'text-muted'}">${nextDoc.document_type} (${expInfo.status})</div>` : '—'}
                      </td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <a href="#/vehicles/detail/${v.id}" class="btn btn-outline-secondary">View</a>
                          <a href="#/vehicles/edit/${v.id}" class="btn btn-outline-primary">Edit</a>
                          <button type="button" class="btn btn-outline-dark chg-veh-status-btn" data-id="${v.id}">Status</button>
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

      container.querySelector('#vehSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#vehClassFilter').addEventListener('change', e => { state.vehicleClass = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#vehTypeFilter').addEventListener('change', e => { state.type = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#vehStatusFilter').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#vehLicFilter').addEventListener('change', e => { state.licence = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#vehReset').addEventListener('click', () => { state = { query: '', type: 'All', vehicleClass: 'All', status: 'All', licence: 'All', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelector('#exportVehBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_vehicles.xlsx', 'Vehicles', filtered, [
          { label: 'Registration', key: 'registration_number' },
          { label: 'Make', key: 'make' },
          { label: 'Model', key: 'model' },
          { label: 'Type', key: 'vehicle_type' },
          { label: 'Seats', key: 'passenger_capacity' },
          { label: 'Load (kg)', key: 'load_capacity_kg' },
          { label: 'Licence Category', key: 'licence_category' },
          { label: 'Status', key: 'status' }
        ]);
      });

      container.querySelectorAll('.chg-veh-status-btn').forEach(b => {
        b.addEventListener('click', () => {
          const veh = global.StorageService.getById('vehicles', b.getAttribute('data-id'));
          if (veh) openChangeVehicleStatusModal(veh, renderList);
        });
      });
    }

    renderList();
  });

  // SCREEN 15: Add / Edit Vehicle
  function renderVehicleForm({ container, params }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('vehicles', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Vehicle not found.', 'danger');
      global.Router.navigate('/vehicles');
      return;
    }

    const v = existing || {
      registration_number: '', registration_date: global.StorageService.getRefDate(),
      make: '', model: '', manufacturing_year: '', vehicle_class: 'Passenger', vehicle_type: 'Car / Sedan', vehicle_type_id: 'VT-03',
      colour: '', fuel_type: 'Diesel', transmission: 'Manual',
      passenger_capacity: 4, load_capacity_kg: '', licence_category: 'Light',
      current_odometer: 0, status: 'Active', other_reason: '', photo: null, notes: ''
    };

    const docs = isEdit ? global.StorageService.getAll('vehicleDocuments').filter(d => d.owner_type === 'Vehicle' && d.owner_id === existing.id && d.is_current) : [];
    const curReg = docs.find(d => d.document_type === 'Registration') || { document_number: '', issue_date: '', expiry_date: '', file_name: '' };
    const curIns = docs.find(d => d.document_type === 'Insurance') || { document_number: '', issue_date: '', expiry_date: '', file_name: '' };

    container.innerHTML = `
      ${global.UI.pageHeader({
        title: isEdit ? 'Edit vehicle' : 'Add vehicle',
        subtitle: 'Seats do not count the driver. Add the registration and insurance under Documents.',
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicle list', hash: '#/vehicles' }, { label: isEdit ? 'Edit vehicle' : 'Add vehicle' }]
      })}

      <div class="enterprise-card p-4">
        <div id="vehFormErr" class="alert alert-danger py-2 small d-none"></div>
        <form id="vehForm" novalidate>
          <div class="section-header-bar">Vehicle details</div>
          <div class="row g-3 mb-4">
            <div class="col-md-3">
              <label class="form-label fw-semibold">Registration number*</label>
              <input type="text" class="form-control" id="vRegNo" value="${global.UI.esc(v.registration_number)}" placeholder="e.g. DXB 10007" required>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Registration date*</label>
              <input type="date" class="form-control" id="vRegDate" value="${global.UI.esc(v.registration_date)}" required>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Make*</label>
              <input type="text" class="form-control" id="vMake" value="${global.UI.esc(v.make)}" required>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Model*</label>
              <input type="text" class="form-control" id="vModel" value="${global.UI.esc(v.model)}" required>
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold">Mfg year</label>
              <input type="number" class="form-control" id="vYear" value="${global.UI.esc(v.manufacturing_year)}">
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold">Vehicle class*</label>
              <select class="form-select" id="vClass">
                ${VEHICLE_CLASSES.map(c => `<option value="${c}" ${(v.vehicle_class || 'Passenger') === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" for="vType">Vehicle type*</label>
              <select class="form-select" id="vType">
                ${typeOptionsHtml(v)}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold">Colour</label>
              <input type="text" class="form-control" id="vColour" value="${global.UI.esc(v.colour)}">
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold">Fuel type*</label>
              <select class="form-select" id="vFuel">
                ${FUEL_TYPES.map(f => `<option value="${f}" ${v.fuel_type === f ? 'selected' : ''}>${f}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Transmission*</label>
              <select class="form-select" id="vTrans">
                ${TRANSMISSIONS.map(t => `<option value="${t}" ${v.transmission === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Passenger capacity* (excl. driver)</label>
              <input type="number" min="1" class="form-control" id="vSeats" value="${v.passenger_capacity}" required>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Load capacity (kg)</label>
              <input type="number" min="0" class="form-control" id="vLoad" value="${v.load_capacity_kg ?? ''}" placeholder="Optional">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Licence category*</label>
              <select class="form-select" id="vLicCat">
                <option value="Light" ${v.licence_category === 'Light' ? 'selected' : ''}>Light</option>
                <option value="Heavy" ${v.licence_category === 'Heavy' ? 'selected' : ''}>Heavy</option>
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Current odometer (km)</label>
              <input type="number" min="0" class="form-control" id="vOdo" value="${v.current_odometer ?? 0}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" for="vSite">Base site</label>
              <select class="form-select" id="vSite"><option value="">—</option>${global.StorageService.getSites().map(st => `<option value="${st.id}" ${v.base_site_id === st.id ? 'selected' : ''}>${global.UI.esc(st.name)}</option>`).join('')}</select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" for="vSvcKm">Service every (km)</label>
              <input type="number" min="0" class="form-control" id="vSvcKm" value="${v.service_interval_km ?? 10000}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" for="vNextKm">Next service at (km)</label>
              <input type="number" min="0" class="form-control" id="vNextKm" value="${v.next_service_km ?? ''}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" for="vNextDate">Next service by (date)</label>
              <input type="date" class="form-control" id="vNextDate" value="${global.UI.esc(v.next_service_date || '')}">
            </div>
          </div>

          <div class="section-header-bar">Status &amp; documents</div>
          <div class="row g-3 mb-4">
            <div class="col-md-3">
              <label class="form-label fw-semibold">Status*</label>
              <select class="form-select" id="vStatus">
                ${VEHICLE_STATUSES.map(s => `<option value="${s}" ${v.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3 ${v.status === 'Other' ? '' : 'd-none'}" id="vOtherWrap">
              <label class="form-label fw-semibold">Other reason*</label>
              <input type="text" class="form-control" id="vOtherReason" value="${global.UI.esc(v.other_reason)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Photo</label>
              <input type="file" class="form-control" id="vPhoto" accept="image/*">
              <div class="form-text small" id="vPhotoTxt">${v.photo ? global.UI.esc(v.photo) : 'Optional'}</div>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Notes</label>
              <input type="text" class="form-control" id="vNotes" value="${global.UI.esc(v.notes)}">
            </div>

            <div class="col-md-4">
              <label class="form-label fw-semibold">Reg. issue date</label>
              <input type="date" class="form-control" id="vDocRegIssue" value="${global.UI.esc(curReg.issue_date)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Registration expiry*</label>
              <input type="date" class="form-control" id="vDocRegExp" value="${global.UI.esc(curReg.expiry_date)}" required>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Registration copy</label>
              <input type="file" class="form-control" id="vDocRegFile">
              <div class="form-text small" id="vDocRegTxt">${curReg.file_name ? global.UI.esc(curReg.file_name) : 'Optional'}</div>
            </div>

            <div class="col-md-3">
              <label class="form-label fw-semibold">Insurance no. (optional)</label>
              <input type="text" class="form-control" id="vDocInsNo" value="${global.UI.esc(curIns.document_number)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Ins. issue date</label>
              <input type="date" class="form-control" id="vDocInsIssue" value="${global.UI.esc(curIns.issue_date)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Insurance expiry*</label>
              <input type="date" class="form-control" id="vDocInsExp" value="${global.UI.esc(curIns.expiry_date)}" required>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Insurance copy</label>
              <input type="file" class="form-control" id="vDocInsFile">
              <div class="form-text small" id="vDocInsTxt">${curIns.file_name ? global.UI.esc(curIns.file_name) : 'Optional'}</div>
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 pt-3 border-top">
            <a href="#/vehicles" class="btn btn-outline-secondary">Cancel</a>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>
    `;

    let photoName = v.photo;
    let regFileName = curReg.file_name;
    let insFileName = curIns.file_name;
    container.querySelector('#vPhoto').addEventListener('change', e => {
      const f = e.target.files[0];
      if (!f) return;
      container.querySelector('#vPhotoTxt').textContent = f.name;
      if (f.size <= 350 * 1024) {
        const reader = new FileReader();
        reader.onload = () => { photoName = reader.result; };
        reader.readAsDataURL(f);
      } else {
        photoName = f.name;
      }
    });
    container.querySelector('#vDocRegFile').addEventListener('change', e => { if (e.target.files[0]) { regFileName = e.target.files[0].name; container.querySelector('#vDocRegTxt').textContent = regFileName; } });
    container.querySelector('#vDocInsFile').addEventListener('change', e => { if (e.target.files[0]) { insFileName = e.target.files[0].name; container.querySelector('#vDocInsTxt').textContent = insFileName; } });

    container.querySelector('#vStatus').addEventListener('change', e => {
      container.querySelector('#vOtherWrap').classList.toggle('d-none', e.target.value !== 'Other');
    });
    container.querySelector('#vClass').addEventListener('change', () => {
      const sel = container.querySelector('#vType');
      const draft = { vehicle_class: container.querySelector('#vClass').value, vehicle_type_id: isEdit ? v.vehicle_type_id : null, vehicle_type: isEdit ? v.vehicle_type : '' };
      const keep = sel.value;
      sel.innerHTML = typeOptionsHtml(draft);
      if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
    });

    container.querySelector('#vehForm').addEventListener('submit', e => {
      e.preventDefault();
      const registration_number = document.getElementById('vRegNo').value.trim();
      const registration_date = document.getElementById('vRegDate').value;
      const make = document.getElementById('vMake').value.trim();
      const model = document.getElementById('vModel').value.trim();
      const passenger_capacity = parseInt(document.getElementById('vSeats').value, 10);
      const status = document.getElementById('vStatus').value;
      const other_reason = document.getElementById('vOtherReason').value.trim();
      const regExp = document.getElementById('vDocRegExp').value;
      const insExp = document.getElementById('vDocInsExp').value;
      const errEl = document.getElementById('vehFormErr');

      if (!registration_number || !registration_date || !make || !model || isNaN(passenger_capacity) || passenger_capacity < 1 || !regExp || !insExp) {
        errEl.textContent = 'Please complete all mandatory fields (*) including Registration and Insurance expiry dates.';
        errEl.classList.remove('d-none');
        return;
      }
      if (!global.ValidationService.isUnique('vehicles', 'registration_number', registration_number, existing?.id || null)) {
        errEl.textContent = 'A vehicle with this registration number already exists.';
        errEl.classList.remove('d-none');
        return;
      }
      if (status === 'Other' && !other_reason) {
        errEl.textContent = 'Other reason is required when Status is Other.';
        errEl.classList.remove('d-none');
        return;
      }

      const typeId = document.getElementById('vType').value;
      const typeRec = global.StorageService.getById('vehicleTypes', typeId);
      const payload = {
        registration_number,
        registration_date,
        make,
        model,
        manufacturing_year: document.getElementById('vYear').value ? parseInt(document.getElementById('vYear').value, 10) : null,
        vehicle_class: document.getElementById('vClass').value,
        vehicle_type_id: typeId || null,
        vehicle_type: typeRec ? typeRec.name : '',
        colour: document.getElementById('vColour').value.trim(),
        fuel_type: document.getElementById('vFuel').value,
        transmission: document.getElementById('vTrans').value,
        passenger_capacity,
        load_capacity_kg: document.getElementById('vLoad').value ? parseInt(document.getElementById('vLoad').value, 10) : null,
        licence_category: document.getElementById('vLicCat').value,
        current_odometer: parseInt(document.getElementById('vOdo').value || '0', 10),
        base_site_id: document.getElementById('vSite').value || null,
        service_interval_km: document.getElementById('vSvcKm').value ? parseInt(document.getElementById('vSvcKm').value, 10) : null,
        next_service_km: document.getElementById('vNextKm').value ? parseInt(document.getElementById('vNextKm').value, 10) : null,
        next_service_date: document.getElementById('vNextDate').value || null,
        status,
        other_reason: status === 'Other' ? other_reason : '',
        photo: photoName,
        notes: document.getElementById('vNotes').value.trim()
      };

      let vehId;
      if (isEdit) {
        global.StorageService.update('vehicles', existing.id, payload);
        vehId = existing.id;
        // Update current docs if present
        if (curReg.id) {
          global.StorageService.update('vehicleDocuments', curReg.id, {
            document_number: registration_number,
            issue_date: document.getElementById('vDocRegIssue').value,
            expiry_date: regExp,
            file_name: regFileName
          });
        }
        if (curIns.id) {
          global.StorageService.update('vehicleDocuments', curIns.id, {
            document_number: document.getElementById('vDocInsNo').value.trim(),
            issue_date: document.getElementById('vDocInsIssue').value,
            expiry_date: insExp,
            file_name: insFileName
          });
        }
        global.ActivityLogService.log('Vehicles', 'Update', `Updated vehicle ${registration_number}`, 'vehicle', vehId, []);
        global.UI.toast(`Vehicle ${registration_number} updated.`);
      } else {
        const created = global.StorageService.create('vehicles', payload, 'VEH');
        vehId = created.id;
        global.StorageService.create('vehicleDocuments', {
          owner_type: 'Vehicle', owner_id: vehId, document_type: 'Registration',
          document_number: registration_number,
          issue_date: document.getElementById('vDocRegIssue').value,
          expiry_date: regExp, is_current: true, file_name: regFileName || '', notes: ''
        }, 'DOC');
        global.StorageService.create('vehicleDocuments', {
          owner_type: 'Vehicle', owner_id: vehId, document_type: 'Insurance',
          document_number: document.getElementById('vDocInsNo').value.trim() || `INS-${vehId}`,
          issue_date: document.getElementById('vDocInsIssue').value,
          expiry_date: insExp, is_current: true, file_name: insFileName || '', notes: ''
        }, 'DOC');
        global.ActivityLogService.log('Vehicles', 'Create', `Added vehicle ${registration_number} (${make} ${model})`, 'vehicle', vehId, []);
        global.UI.toast(`Vehicle ${registration_number} added.`);
      }

      global.Router.navigate('/vehicles');
    });
  }

  global.Router.register('/vehicles/add', renderVehicleForm);
  global.Router.register('/vehicles/edit/:id', renderVehicleForm);

  // SCREEN 16 & 16b: Vehicle Detail
  global.Router.register('/vehicles/detail/:id', ({ container, params, query }) => {
    let v = global.StorageService.getById('vehicles', params.id);
    if (!v) {
      global.UI.toast('Vehicle not found.', 'danger');
      global.Router.navigate('/vehicles');
      return;
    }

    let activeTab = (query && query.get('tab')) || 'overview';

    function renderDetail() {
      v = global.StorageService.getById('vehicles', params.id);
      const refDate = global.StorageService.getRefDate();
      const elig = global.StorageService.getVehicleEligibility(v.id);
      const docs = global.StorageService.getAll('vehicleDocuments')
        .filter(d => d.owner_type === 'Vehicle' && d.owner_id === v.id)
        .sort((a, b) => Number(b.is_current) - Number(a.is_current));

      const runs = global.StorageService.getAll('dailyTransportRuns').filter(r => r.vehicle_id === v.id);
      const jobs = global.StorageService.getAll('jobs').filter(j => j.vehicle_id === v.id);
      const mot = global.StorageService.getVehicleMotorability(v.id);
      const allIssues = global.StorageService.withNewestFirst(global.StorageService.getAll('vehicleIssues').filter(i => i.vehicle_id === v.id));
      const allTrips = [
        ...runs.map(r => {
          const drv = global.StorageService.getDriverWithUser(r.driver_id);
          return {
            source_kind: 'run',
            source_id: r.id,
            detail_hash: `#/daily-transport/detail/${r.id}`,
            reference_no: r.run_number,
            source_label: 'Daily Transport',
            title: r.name,
            date: r.date,
            planned_start: r.planned_start,
            planned_end: r.planned_end,
            actual_start: r.actual_start,
            actual_end: r.actual_end,
            driver_name: drv ? drv.full_name : 'Driver Not Assigned',
            status: r.status
          };
        }),
        ...jobs.map(j => {
          const drv = global.StorageService.getDriverWithUser(j.driver_id);
          const tt = global.StorageService.getTripTypeName(j.trip_type_id);
          return {
            source_kind: 'job',
            source_id: j.id,
            detail_hash: `#/trip-sheets/detail/${j.id}`,
            reference_no: j.trip_number || j.job_number,
            source_label: 'Trip Sheet',
            title: tt,
            date: j.date,
            planned_start: (j.planned_start || '').slice(11, 16),
            planned_end: (j.expected_end || '').slice(11, 16),
            actual_start: j.actual_start ? j.actual_start.slice(11, 16) : null,
            actual_end: j.actual_end ? j.actual_end.slice(11, 16) : null,
            driver_name: drv ? drv.full_name : 'Unassigned',
            status: j.status
          };
        })
      ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const todayTrips = allTrips.filter(t => t.date === refDate);
      const odoLogs = global.StorageService.getAll('vehicleOdometerLogs').filter(o => o.vehicle_id === v.id);

      const runDelays = global.StorageService.getAll('dailyTransportRunDelays').filter(d => runs.some(r => r.id === d.run_id));
      const jobDelays = global.StorageService.getAll('jobDelays').filter(d => jobs.some(j => j.id === d.job_id));

      // Utilisation calc (05:00-22:00 = 17h window)
      const completedTrips = allTrips.filter(t => t.status === 'Completed');
      const totalMins = completedTrips.reduce((sum, t) => {
        const s = global.ValidationService.timeToMinutes(t.actual_start || t.planned_start);
        const e = global.ValidationService.timeToMinutes(t.actual_end || t.planned_end);
        return sum + (s !== null && e !== null && e > s ? (e - s) : 0);
      }, 0);
      const utilHours = (totalMins / 60).toFixed(1);
      const utilPct = Math.min(100, Math.round((totalMins / (17 * 60)) * 100));

      let tabBody = '';
      if (activeTab === 'overview') {
        tabBody = `
          <div class="row g-3 small">
            <div class="col-md-6">
              <div class="p-3 border rounded bg-light-subtle h-100">
                <h6 class="fw-bold mb-2">Specifications</h6>
                <dl class="row mb-0">
                  <dt class="col-5">Make / Model</dt><dd class="col-7">${global.UI.esc(v.make)} ${global.UI.esc(v.model)}</dd>
                  <dt class="col-5">Vehicle Class</dt><dd class="col-7">${global.UI.statusBadge(v.vehicle_class || 'Passenger')}</dd>
                  <dt class="col-5">Manufacturing Year</dt><dd class="col-7">${v.manufacturing_year || '—'}</dd>
                  <dt class="col-5">Colour</dt><dd class="col-7">${global.UI.esc(v.colour || '—')}</dd>
                  <dt class="col-5">Fuel / Transmission</dt><dd class="col-7">${global.UI.esc(v.fuel_type)} / ${global.UI.esc(v.transmission)}</dd>
                  <dt class="col-5">Passenger seats</dt><dd class="col-7">${v.passenger_capacity} (excl. driver)</dd>
                  <dt class="col-5">Load capacity</dt><dd class="col-7">${v.load_capacity_kg ? v.load_capacity_kg.toLocaleString() + ' kg' : '—'}</dd>
                  <dt class="col-5">Notes</dt><dd class="col-7">${global.UI.esc(v.notes || '—')}</dd>
                </dl>
              </div>
            </div>
            <div class="col-md-6">
              <div class="p-3 border rounded bg-light-subtle h-100">
                <h6 class="fw-bold mb-2">Assignment eligibility &amp; today's schedule</h6>
                <div class="mb-2">${elig.eligible ? '<span class="text-success fw-semibold"><i class="bi bi-check-circle me-1"></i>Eligible for assignments</span>' : `<span class="text-danger fw-semibold"><i class="bi bi-x-circle me-1"></i>Blocked: ${global.UI.esc(elig.reasons.join(', '))}</span>`}</div>
                <div class="fw-semibold mt-3 mb-1">Today (${global.ValidationService.formatDateDisplay(refDate)}):</div>
                ${todayTrips.length ? todayTrips.map(t => `
                  <div class="d-flex justify-content-between border-bottom py-1">
                    <span><a href="${t.detail_hash}" class="text-decoration-none fw-semibold">${global.UI.esc(t.reference_no)}</a> &middot; ${global.UI.esc(t.title)}</span>
                    <span>${global.UI.statusBadge(t.status)}</span>
                  </div>
                `).join('') : '<div class="text-muted">No trips scheduled today.</div>'}
              </div>
            </div>
          </div>
        `;
      } else if (activeTab === 'documents') {
        tabBody = `
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead><tr><th>Document</th><th>Number</th><th>Issue</th><th>Expiry</th><th>Days left</th><th>Status</th><th>Current</th><th>Actions</th></tr></thead>
              <tbody>
                ${docs.map(d => {
                  const info = global.StorageService.getDocumentExpiryInfo(d);
                  return `
                    <tr>
                      <td class="fw-semibold">${global.UI.esc(d.document_type)}</td>
                      <td>${global.UI.esc(d.document_number || '—')}</td>
                      <td>${global.ValidationService.formatDateDisplay(d.issue_date)}</td>
                      <td>${global.ValidationService.formatDateDisplay(d.expiry_date)}</td>
                      <td>${d.is_current ? info.daysLeft : '—'}</td>
                      <td>${global.UI.statusBadge(info.status)}</td>
                      <td>${d.is_current ? '<span class="badge bg-primary-subtle text-primary">Yes</span>' : 'No'}</td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <a href="#/documents/renew/${d.id}" class="btn btn-outline-primary">Renew</a>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else if (activeTab === 'trips') {
        tabBody = `
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead><tr><th>Reference</th><th>Source</th><th>Date</th><th>Driver</th><th>Time</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${allTrips.length ? allTrips.map(t => `
                  <tr>
                    <td class="fw-semibold">${global.UI.esc(t.reference_no)}</td>
                    <td>${global.UI.esc(t.source_label)}</td>
                    <td>${global.ValidationService.formatDateDisplay(t.date)}</td>
                    <td>${global.UI.esc(t.driver_name)}</td>
                    <td>${global.UI.esc(t.planned_start)}&ndash;${global.UI.esc(t.planned_end)}</td>
                    <td>${global.UI.statusBadge(t.status)}</td>
                    <td><a href="${t.detail_hash}" class="btn btn-sm btn-outline-primary">View Details</a></td>
                  </tr>
                `).join('') : `<tr><td colspan="7">${global.UI.emptyState('No trips recorded for this vehicle.')}</td></tr>`}
              </tbody>
            </table>
          </div>
        `;
      } else if (activeTab === 'utilisation') {
        tabBody = `
          <div class="p-3">
            <div class="row g-3 mb-3">
              <div class="col-md-4"><div class="p-3 border rounded"><div class="small text-muted">Completed trips</div><div class="fs-4 fw-bold">${completedTrips.length}</div></div></div>
              <div class="col-md-4"><div class="p-3 border rounded"><div class="small text-muted">Utilised hours (within 17h window)</div><div class="fs-4 fw-bold">${utilHours} h</div></div></div>
              <div class="col-md-4"><div class="p-3 border rounded"><div class="small text-muted">Utilisation %</div><div class="fs-4 fw-bold">${utilPct}%</div></div></div>
            </div>
            <a href="#/reports/utilisation" class="btn btn-outline-primary btn-sm">View period report &rsaquo;</a>
          </div>
        `;
      } else if (activeTab === 'breakdowns') {
        const events = [
          ...runDelays.map(d => ({ source: d.run_id, type: d.event_type, desc: d.description, by: d.reported_by, at: d.reported_at })),
          ...jobDelays.map(d => ({ source: d.job_id, type: 'Delay', desc: d.reason, by: d.reported_by, at: d.reported_at }))
        ];
        tabBody = events.length ? `
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead><tr><th>Source</th><th>Event type</th><th>Description</th><th>Reported by</th><th>Time</th></tr></thead>
              <tbody>
                ${events.map(ev => `<tr><td>${global.UI.esc(ev.source)}</td><td>${global.UI.statusBadge(ev.type)}</td><td>${global.UI.esc(ev.desc)}</td><td>${global.UI.esc(ev.by)}</td><td>${global.ValidationService.formatDateTimeDisplay(ev.at)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="p-4 text-muted text-center">No breakdown or delay reported for this vehicle.</div>`;
      } else if (activeTab === 'issues') {
        tabBody = `
          <div class="d-flex justify-content-between align-items-center mb-2">
            <div class="small">
              Current Motorability: ${global.UI.statusBadge(mot.motorable ? 'Motorable' : 'Not Motorable')}
              ${mot.blockingIssues.length ? `<span class="text-danger ms-2 fw-semibold">${mot.blockingIssues.length} active blocking issue(s)</span>` : ''}
            </div>
            <a href="#/vehicle-issues?vehicleId=${v.id}" class="btn btn-outline-primary btn-sm">Manage in Vehicle Issues</a>
          </div>
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead><tr><th>Issue No.</th><th>Type</th><th>Title</th><th>Severity</th><th>Motorability</th><th>Reported</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${allIssues.length ? allIssues.map(iss => `
                  <tr>
                    <td class="fw-semibold"><a href="#/vehicle-issues/detail/${iss.id}" class="text-decoration-none">${global.UI.esc(iss.issue_number)}</a>${iss.status === 'Closed' && iss.resolution ? `<div class="small">${global.UI.esc(repairedSentence(iss))}</div>` : ''}</td>
                    <td>${global.UI.esc(iss.issue_type)}</td>
                    <td>${global.UI.esc(iss.title)}</td>
                    <td>${global.UI.statusBadge(iss.severity)}</td>
                    <td>${global.UI.statusBadge(iss.motorability)}</td>
                    <td class="small">${global.ValidationService.formatDateTimeDisplay(iss.reported_at)}</td>
                    <td>${global.UI.statusBadge(iss.status)}</td>
                    <td><a href="#/vehicle-issues/detail/${iss.id}" class="btn btn-sm btn-outline-primary">View</a></td>
                  </tr>
                `).join('') : `<tr><td colspan="8">${global.UI.emptyState('No vehicle issues reported for this vehicle.')}</td></tr>`}
              </tbody>
            </table>
          </div>
        `;
      } else if (activeTab === 'service') {
        const svc = global.StorageService.getAll('vehicleServices').filter(x => x.vehicle_id === v.id).sort((a, b) => b.date.localeCompare(a.date));
        const kmLeft = v.next_service_km ? v.next_service_km - (v.current_odometer || 0) : null;
        tabBody = `
          <div class="row g-2 mb-3">
            <div class="col-md-4"><div class="border rounded p-2"><div class="small text-muted">Next service</div><div class="fw-bold">${v.next_service_km ? Number(v.next_service_km).toLocaleString() + ' km' : '—'}${v.next_service_date ? ' or ' + global.ValidationService.formatDateDisplay(v.next_service_date) : ''}</div><div class="small ${kmLeft !== null && kmLeft <= 500 ? 'text-danger fw-semibold' : 'text-muted'}">${kmLeft !== null ? kmLeft.toLocaleString() + ' km to go' : ''}</div></div></div>
            <div class="col-md-4"><div class="border rounded p-2"><div class="small text-muted">Service interval</div><div class="fw-bold">${v.service_interval_km ? Number(v.service_interval_km).toLocaleString() + ' km' : '—'}${v.service_interval_months ? ' / ' + v.service_interval_months + ' months' : ''}</div></div></div>
            <div class="col-md-4 d-flex align-items-center"><button type="button" id="recSvcBtn" class="btn btn-outline-primary btn-sm">Record a service or repair</button></div>
          </div>
          <div class="table-responsive"><table class="table table-enterprise"><thead><tr><th>Date</th><th>Type</th><th>Odometer</th><th>Workshop</th><th>Work done</th><th>Status</th></tr></thead><tbody>
            ${svc.length ? svc.map(x => `<tr><td>${global.ValidationService.formatDateDisplay(x.date)}</td><td>${global.UI.esc(x.type)}</td><td class="tabular">${Number(x.odometer_km || 0).toLocaleString()} km</td><td>${global.UI.esc(x.workshop || '—')}</td><td>${global.UI.esc(x.description || '')}</td><td>${global.UI.statusBadge(x.status)}${x.expected_back ? `<div class="small text-muted">back ${global.ValidationService.formatDayShort(x.expected_back)}</div>` : ''}</td></tr>`).join('') : `<tr><td colspan="6">${global.UI.emptyState('No services recorded.')}</td></tr>`}
          </tbody></table></div>`;
      } else if (activeTab === 'odometer') {
        tabBody = `
          <div class="d-flex justify-content-between align-items-center mb-2"><div class="small text-muted">Drivers record the reading at the start and end of the day. Fix missing or wrong readings here; utilisation uses them.</div><button type="button" id="odoAddBtn" class="btn btn-sm btn-outline-primary">Add or correct a reading</button></div>
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead><tr><th>Driver</th><th>Date</th><th>Start / recorded</th><th>End / recorded</th><th>Distance</th><th>Notes</th></tr></thead>
              <tbody>
                ${odoLogs.length ? odoLogs.map(o => {
                  const drv = global.StorageService.getDriverWithUser(o.driver_id);
                  const dist = o.end_km !== null && o.end_km !== undefined ? `${(o.end_km - o.start_km).toLocaleString()} km` : 'Pending end reading';
                  return `
                    <tr>
                      <td>${global.UI.esc(drv ? drv.full_name : '—')}</td>
                      <td>${global.ValidationService.formatDateDisplay(o.date)}</td>
                      <td>${o.start_km.toLocaleString()} &middot; ${global.UI.esc(o.start_time || '—')}</td>
                      <td>${o.end_km !== null ? o.end_km.toLocaleString() + ' · ' + global.UI.esc(o.end_time || '—') : '—'}</td>
                      <td class="fw-semibold">${dist}</td>
                      <td class="small text-muted">${global.UI.esc(o.notes || '—')}${o.corrected_by ? ` <span class="badge bg-light text-dark border">corrected by ${global.UI.esc(o.corrected_by)}</span>` : ''}</td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="6">${global.UI.emptyState('No odometer logs recorded.')}</td></tr>`}
              </tbody>
            </table>
          </div>
        `;
      }

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `${v.registration_number} — ${v.make} ${v.model}`,
          subtitle: `${v.vehicle_type} · ${v.passenger_capacity} passenger seats`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicle list', hash: '#/vehicles' }, { label: v.registration_number }],
          actionsHtml: `
            ${!elig.eligible || v.status === 'Under Maintenance' ? `<a href="#/vehicles/replace/${v.id}" class="btn btn-danger btn-sm">Plan replacement</a>` : ''}
            <a href="#/vehicle-issues?vehicle=${v.id}&report=1" class="btn btn-outline-warning btn-sm">Report issue</a>
            <button type="button" id="vehDetailStatusBtn" class="btn btn-outline-dark btn-sm">Change status</button>
            <a href="#/documents/add?ownerType=Vehicle&ownerId=${v.id}" class="btn btn-outline-primary btn-sm">Renew / Add document</a>
            <a href="#/vehicles/edit/${v.id}" class="btn btn-primary btn-sm">Edit</a>
          `
        })}

        <div class="row g-3 mb-3">
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Class / Type</div><div class="fw-bold">${global.UI.esc(v.vehicle_class || 'Passenger')} &middot; ${global.UI.esc(v.vehicle_type)}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Seats / Load</div><div class="fw-bold">${v.passenger_capacity} seats${v.load_capacity_kg ? ` &middot; ${v.load_capacity_kg} kg` : ''}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Licence cat.</div><div class="fw-bold">${global.UI.esc(v.licence_category)}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Odometer</div><div class="fw-bold">${(v.current_odometer || 0).toLocaleString()} km</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Motorability</div><div>${global.UI.statusBadge(mot.motorable ? 'Motorable' : 'Not Motorable')}</div><div class="small text-muted mt-1">${mot.openIssues.length} open issue(s)</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Status</div><div>${global.UI.statusBadge(v.status)}</div></div></div>
        </div>
        ${(() => {
          const vst = global.OpsService.getVehicleStatusAt(v.id);
          if (vst && vst.duty) return '';
          const held = global.RequestService.custodyOf(v.id);
          if (!held) return '';
          const kind = held.kind === 'overnight' ? 'overnight' : 'break';
          return `<div class="alert alert-light border py-2 small r7-custody"><i class="bi bi-person me-1" aria-hidden="true"></i><i class="bi bi-geo-alt me-1" aria-hidden="true"></i>With ${global.UI.esc(held.driver || '—')} at ${global.UI.esc(held.place || '—')} (${kind}) since ${global.UI.esc(String(held.from || '').slice(11, 16))}</div>`;
        })()}

        <div class="enterprise-card">
          <ul class="nav nav-tabs px-3 pt-2">
            ${[
              ['overview', 'Overview'],
              ['documents', `Documents (${docs.length})`],
              ['issues', `Issues (${allIssues.length})`],
              ['trips', `Trip history (${allTrips.length})`],
              ['utilisation', 'Utilisation'],
              ['breakdowns', 'Breakdowns'],
              ['service', 'Service'],
              ['odometer', `Odometer log (${odoLogs.length})`]
            ].map(([k, lbl]) => `
              <li class="nav-item">
                <button type="button" class="nav-link ${activeTab === k ? 'active fw-semibold' : ''}" data-vtab="${k}">${lbl}</button>
              </li>
            `).join('')}
          </ul>
          <div class="p-3">${tabBody}</div>
        </div>
      `;

      container.querySelectorAll('[data-vtab]').forEach(btn => {
        btn.addEventListener('click', () => { activeTab = btn.getAttribute('data-vtab'); renderDetail(); });
      });
      container.querySelector('#vehDetailStatusBtn').addEventListener('click', () => {
        openChangeVehicleStatusModal(v, () => global.Router.reload());
      });
      container.querySelector('#recSvcBtn')?.addEventListener('click', () => {
        const ref = global.StorageService.getRefDate();
        const { modalEl, modal } = global.UI.showModal({
          title: `Record service · ${v.registration_number}`,
          bodyHtml: `<div class="row g-2">
            <div class="col-6"><label class="form-label fw-semibold" for="svDate">Date*</label><input type="date" id="svDate" class="form-control" value="${ref}"></div>
            <div class="col-6"><label class="form-label fw-semibold" for="svType">Type*</label><select id="svType" class="form-select"><option>Scheduled service</option><option>Repair</option><option>Tyres</option><option>Inspection</option></select></div>
            <div class="col-6"><label class="form-label fw-semibold" for="svKm">Odometer (km)*</label><input type="number" id="svKm" class="form-control" value="${v.current_odometer || 0}"></div>
            <div class="col-6"><label class="form-label fw-semibold" for="svWs">Workshop</label><input type="text" id="svWs" class="form-control"></div>
            <div class="col-12"><label class="form-label fw-semibold" for="svDesc">Work done*</label><input type="text" id="svDesc" class="form-control"></div>
            <div class="col-12"><div class="form-check"><input type="checkbox" class="form-check-input" id="svNext" checked><label class="form-check-label small" for="svNext">Set the next service ${v.service_interval_km ? Number(v.service_interval_km).toLocaleString() + ' km' : ''} after this one</label></div></div>
          </div>`,
          footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="svSave" class="btn btn-primary">Save</button>`
        });
        modalEl.querySelector('#svSave').addEventListener('click', () => {
          const date = modalEl.querySelector('#svDate').value;
          const km = parseInt(modalEl.querySelector('#svKm').value || '0', 10);
          const desc = modalEl.querySelector('#svDesc').value.trim();
          if (!date || !desc) { global.UI.toast('Enter the date and the work done.', 'danger'); return; }
          global.StorageService.create('vehicleServices', { vehicle_id: v.id, date, odometer_km: km, type: modalEl.querySelector('#svType').value, workshop: modalEl.querySelector('#svWs').value.trim(), description: desc, status: 'Completed', recorded_by: 'Admin' }, 'VS');
          const patch = { last_service_km: km, last_service_date: date };
          if (modalEl.querySelector('#svNext').checked && v.service_interval_km) { patch.next_service_km = km + v.service_interval_km; if (v.service_interval_months) { const d = new Date(date + 'T00:00:00'); d.setMonth(d.getMonth() + v.service_interval_months); patch.next_service_date = global.ValidationService.toLocalDateStr(d); } }
          if (km > (v.current_odometer || 0)) patch.current_odometer = km;
          global.StorageService.update('vehicles', v.id, patch);
          global.ActivityLogService.log('Vehicles', 'Service', `${v.registration_number}: ${desc}`, 'vehicle', v.id, []);
          modal.hide();
          global.AppUI.refreshTopbarBadges();
          global.UI.toast('Service recorded.');
          renderDetail();
        });
      });
      container.querySelector('#odoAddBtn')?.addEventListener('click', () => {
        const ref = global.StorageService.getRefDate();
        const missing = global.StorageService.getAll('vehicleOdometerLogs').filter(o => o.vehicle_id === v.id && (o.end_km === null || o.end_km === undefined) && o.date < ref);
        const { modalEl, modal } = global.UI.showModal({
          title: `Odometer · ${v.registration_number}`,
          bodyHtml: `<div class="row g-2">
            <div class="col-12"><label class="form-label fw-semibold" for="odDay">Day*</label><select id="odDay" class="form-select">${missing.map(o => `<option value="${o.id}">${global.ValidationService.formatDayShort(o.date)}: end reading missing (start ${Number(o.start_km).toLocaleString()} km)</option>`).join('')}<option value="new">Another day (new reading)</option></select></div>
            <div class="col-6 d-none" id="odDateWrap"><label class="form-label fw-semibold" for="odDate">Date</label><input type="date" id="odDate" class="form-control" value="${ref}"></div>
            <div class="col-6 d-none" id="odStartWrap"><label class="form-label fw-semibold" for="odStart">Start km</label><input type="number" id="odStart" class="form-control" value="${v.current_odometer || 0}"></div>
            <div class="col-6"><label class="form-label fw-semibold" for="odEnd">End km*</label><input type="number" id="odEnd" class="form-control"></div>
            <div class="col-12"><label class="form-label fw-semibold" for="odNote">Source*</label><input type="text" id="odNote" class="form-control" placeholder="e.g. Reading from the driver's photo"></div>
          </div>`,
          footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="odSave" class="btn btn-primary">Save</button>`
        });
        const daySel = modalEl.querySelector('#odDay');
        const toggle = () => { const isNew = daySel.value === 'new'; modalEl.querySelector('#odDateWrap').classList.toggle('d-none', !isNew); modalEl.querySelector('#odStartWrap').classList.toggle('d-none', !isNew); };
        daySel.addEventListener('change', toggle); toggle();
        modalEl.querySelector('#odSave').addEventListener('click', () => {
          const end = parseInt(modalEl.querySelector('#odEnd').value || '', 10);
          const note = modalEl.querySelector('#odNote').value.trim();
          if (!end || !note) { global.UI.toast('Enter the end reading and where it came from.', 'danger'); return; }
          if (daySel.value === 'new') {
            const start = parseInt(modalEl.querySelector('#odStart').value || '0', 10);
            if (end < start) { global.UI.toast('The end reading cannot be lower than the start.', 'danger'); return; }
            global.StorageService.create('vehicleOdometerLogs', { vehicle_id: v.id, driver_id: null, date: modalEl.querySelector('#odDate').value, start_km: start, start_time: '', end_km: end, end_time: '', photo: null, notes: note, corrected_by: 'Admin' }, 'ODO');
          } else {
            const o = global.StorageService.getById('vehicleOdometerLogs', daySel.value);
            if (end < o.start_km) { global.UI.toast('The end reading cannot be lower than the start.', 'danger'); return; }
            global.StorageService.update('vehicleOdometerLogs', o.id, { end_km: end, end_time: '—', notes: note, corrected_by: 'Admin' });
          }
          if (end > (v.current_odometer || 0)) global.StorageService.update('vehicles', v.id, { current_odometer: end });
          global.ActivityLogService.log('Vehicles', 'Odometer', `${v.registration_number}: reading ${end} km entered by admin (${note})`, 'vehicle', v.id, []);
          modal.hide();
          global.AppUI.refreshTopbarBadges();
          global.UI.toast('Reading saved.');
          renderDetail();
        });
      });
    }

    renderDetail();
  });

  global.VehicleHelpers = { openChangeVehicleStatusModal };
})(window);
