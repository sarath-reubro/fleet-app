(function (global) {
  'use strict';

  const LOCATION_TYPES = { map: (...a) => (global.StorageService.peekSettings().location_types || ['Other']).map(...a), includes: (v) => (global.StorageService.peekSettings().location_types || []).includes(v) };

  // SCREEN 19: Location List
  global.Router.register('/locations', ({ container }) => {
    let state = { query: '', type: 'All', status: 'All', page: 1 };

    function renderList() {
      const all = global.StorageService.withNewestFirst(global.StorageService.getAll('locations'));
      const filtered = all.filter(l => {
        if (state.type !== 'All' && l.type !== state.type) return false;
        if (state.status !== 'All' && l.status !== state.status) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${l.name} ${l.short_code} ${l.alias} ${l.city}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Locations',
          subtitle: 'Work sites, accommodations, airports, hospitals, hotels and suppliers used by routes, timetables and trips. Location types are set in Settings.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Locations' }, { label: 'Location list' }],
          actionsHtml: `
            <button type="button" class="btn btn-outline-secondary btn-sm" id="exportLocationsBtn"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/locations/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add location</a>
          `
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="locSearch" class="form-control form-control-sm" placeholder="Name or code" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Type</label>
              <select id="locTypeFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                ${LOCATION_TYPES.map(t => `<option value="${t}" ${state.type === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Status</label>
              <select id="locStatusFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Active" ${state.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${state.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-md-2 d-flex gap-2">
              <button type="button" id="locResetBtn" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Code</th>
                  <th>City / area</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(l => `
                  <tr>
                    <td class="fw-semibold">${global.UI.esc(l.name)}${l.alias ? `<div class="small text-muted">${global.UI.esc(l.alias)}</div>` : ''}</td>
                    <td>${global.UI.esc(l.type)}</td>
                    <td><code>${global.UI.esc(l.short_code || '—')}</code></td>
                    <td>${global.UI.esc(l.city || '—')}</td>
                    <td>${global.UI.statusBadge(l.status)}</td>
                    <td>
                      <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary view-loc-btn" data-id="${l.id}">View</button>
                        <a href="#/locations/edit/${l.id}" class="btn btn-outline-primary">Edit</a>
                        <button type="button" class="btn btn-outline-${l.status === 'Active' ? 'danger' : 'success'} toggle-loc-btn" data-id="${l.id}">
                          ${l.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="6">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#locSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#locTypeFilter').addEventListener('change', e => { state.type = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#locStatusFilter').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#locResetBtn').addEventListener('click', () => { state = { query: '', type: 'All', status: 'All', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(btn => btn.addEventListener('click', () => { state.page = Number(btn.getAttribute('data-page')); renderList(); }));

      container.querySelector('#exportLocationsBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_locations.xlsx', 'Locations', filtered, [
          { label: 'ID', key: 'id' },
          { label: 'Name', key: 'name' },
          { label: 'Type', key: 'type' },
          { label: 'Short Code', key: 'short_code' },
          { label: 'City / Area', key: 'city' },
          { label: 'Status', key: 'status' }
        ]);
        global.ActivityLogService.log('Locations', 'Export', `Exported ${filtered.length} location(s)`);
      });

      container.querySelectorAll('.view-loc-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const loc = global.StorageService.getById('locations', btn.getAttribute('data-id'));
          if (!loc) return;
          global.UI.showModal({
            title: `Location — ${loc.name}`,
            bodyHtml: `
              <dl class="row mb-0 small">
                <dt class="col-sm-4">Name</dt><dd class="col-sm-8 fw-semibold">${global.UI.esc(loc.name)}</dd>
                <dt class="col-sm-4">Type</dt><dd class="col-sm-8">${global.UI.esc(loc.type)}</dd>
                <dt class="col-sm-4">Short code</dt><dd class="col-sm-8">${global.UI.esc(loc.short_code || '—')}</dd>
                <dt class="col-sm-4">Alias</dt><dd class="col-sm-8">${global.UI.esc(loc.alias || '—')}</dd>
                <dt class="col-sm-4">City / area</dt><dd class="col-sm-8">${global.UI.esc(loc.city || '—')}</dd>
                <dt class="col-sm-4">Coordinates</dt><dd class="col-sm-8">${loc.latitude !== null && loc.latitude !== undefined && loc.longitude !== null && loc.longitude !== undefined ? `${loc.latitude}, ${loc.longitude}` : '—'}</dd>
                <dt class="col-sm-4">Address</dt><dd class="col-sm-8">${global.UI.esc(loc.address || '—')}</dd>
                <dt class="col-sm-4">Status</dt><dd class="col-sm-8">${global.UI.statusBadge(loc.status)}</dd>
                <dt class="col-sm-4">Notes</dt><dd class="col-sm-8">${global.UI.esc(loc.notes || '—')}</dd>
              </dl>
            `,
            footerHtml: `<a href="#/locations/edit/${loc.id}" class="btn btn-primary btn-sm" data-bs-dismiss="modal">Edit</a> <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>`
          });
        });
      });

      container.querySelectorAll('.toggle-loc-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const loc = global.StorageService.getById('locations', btn.getAttribute('data-id'));
          if (!loc) return;
          const nextStatus = loc.status === 'Active' ? 'Inactive' : 'Active';
          global.UI.confirmDialog({
            title: `${nextStatus === 'Inactive' ? 'Deactivate' : 'Activate'} location`,
            message: `${nextStatus === 'Inactive' ? 'Deactivate' : 'Activate'} location "${loc.name}" (${loc.type})? Referenced history will be preserved.`,
            confirmLabel: nextStatus === 'Inactive' ? 'Deactivate' : 'Activate',
            confirmClass: nextStatus === 'Inactive' ? 'btn-danger' : 'btn-success',
            onConfirm: () => {
              global.StorageService.update('locations', loc.id, { status: nextStatus });
              global.ActivityLogService.log('Locations', nextStatus === 'Active' ? 'Activate' : 'Deactivate', `${nextStatus} location ${loc.name}`, 'location', loc.id, [{ field: 'Status', previous: loc.status, updated: nextStatus }]);
              global.UI.toast(`Location ${loc.name} set to ${nextStatus}.`);
              renderList();
            }
          });
        });
      });
    }

    renderList();
  });

  // SCREEN 20: Add / Edit Location
  function renderLocationForm({ container, params }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('locations', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Location not found.', 'danger');
      global.Router.navigate('/locations');
      return;
    }

    const loc = existing || { name: '', type: 'Work site', short_code: '', alias: '', city: '', status: 'Active', address: '', latitude: '', longitude: '', notes: '' };

    container.innerHTML = `
      ${global.UI.pageHeader({
        title: isEdit ? 'Edit location' : 'Add location',
        subtitle: 'Name + Type combination must be unique.',
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Locations', hash: '#/locations' }, { label: isEdit ? 'Edit location' : 'Add location' }]
      })}

      <div class="enterprise-card p-4">
        <div id="locFormErr" class="alert alert-danger py-2 small d-none"></div>
        <form id="locForm" novalidate>
          <div class="row g-3">
            <div class="col-md-4">
              <label class="form-label fw-semibold">Name*</label>
              <input type="text" class="form-control" id="locName" value="${global.UI.esc(loc.name)}" required>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Type*</label>
              <select class="form-select" id="locType" required>
                ${LOCATION_TYPES.map(t => `<option value="${t}" ${loc.type === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Short code</label>
              <input type="text" class="form-control" id="locCode" value="${global.UI.esc(loc.short_code)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Alias</label>
              <input type="text" class="form-control" id="locAlias" value="${global.UI.esc(loc.alias)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">City / area</label>
              <input type="text" class="form-control" id="locCity" value="${global.UI.esc(loc.city)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Status*</label>
              <select class="form-select" id="locStatus" required>
                <option value="Active" ${loc.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${loc.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Latitude</label>
              <input type="number" step="any" min="-90" max="90" class="form-control" id="locLat" value="${loc.latitude !== null && loc.latitude !== undefined ? global.UI.esc(loc.latitude) : ''}" placeholder="e.g. 24.9857 (-90 to 90)">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Longitude</label>
              <input type="number" step="any" min="-180" max="180" class="form-control" id="locLng" value="${loc.longitude !== null && loc.longitude !== undefined ? global.UI.esc(loc.longitude) : ''}" placeholder="e.g. 55.0273 (-180 to 180)">
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold">Address</label>
              <input type="text" class="form-control" id="locAddress" value="${global.UI.esc(loc.address)}">
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold">Notes</label>
              <input type="text" class="form-control" id="locNotes" value="${global.UI.esc(loc.notes)}">
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <a href="#/locations" class="btn btn-outline-secondary">Cancel</a>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>
    `;

    container.querySelector('#locForm').addEventListener('submit', e => {
      e.preventDefault();
      const name = document.getElementById('locName').value.trim();
      const type = document.getElementById('locType').value;
      const payload = {
        name,
        type,
        short_code: document.getElementById('locCode').value.trim(),
        alias: document.getElementById('locAlias').value.trim(),
        city: document.getElementById('locCity').value.trim(),
        status: document.getElementById('locStatus').value,
        address: document.getElementById('locAddress').value.trim(),
        notes: document.getElementById('locNotes').value.trim()
      };
      const errEl = document.getElementById('locFormErr');
      const coordCheck = global.ValidationService.validateCoordinatePair(
        document.getElementById('locLat').value,
        document.getElementById('locLng').value
      );
      if (!coordCheck.valid) {
        errEl.textContent = coordCheck.message;
        errEl.classList.remove('d-none');
        return;
      }
      payload.latitude = coordCheck.latitude;
      payload.longitude = coordCheck.longitude;

      if (!name || !type) {
        errEl.textContent = 'Name and Type are required.';
        errEl.classList.remove('d-none');
        return;
      }

      const duplicate = global.StorageService.getAll('locations').some(l =>
        l.id !== (existing?.id || null) &&
        l.name.trim().toLowerCase() === name.toLowerCase() &&
        l.type === type
      );
      if (duplicate) {
        errEl.textContent = `A location named "${name}" with type "${type}" already exists.`;
        errEl.classList.remove('d-none');
        return;
      }

      if (isEdit) {
        global.StorageService.update('locations', existing.id, payload);
        global.ActivityLogService.log('Locations', 'Update', `Updated location ${name}`, 'location', existing.id, [
          { field: 'Name', previous: existing.name, updated: name },
          { field: 'Status', previous: existing.status, updated: payload.status }
        ]);
        global.UI.toast(`Location "${name}" updated.`);
      } else {
        const created = global.StorageService.create('locations', payload, 'LOC');
        global.ActivityLogService.log('Locations', 'Create', `Created location ${name} (${type})`, 'location', created.id, []);
        global.UI.toast(`Location "${name}" created.`);
      }
      global.Router.navigate('/locations');
    });
  }

  global.Router.register('/locations/add', renderLocationForm);
  global.Router.register('/locations/edit/:id', renderLocationForm);
})(window);
