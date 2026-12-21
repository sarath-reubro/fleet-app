(function (global) {
  'use strict';

  const LOCATION_TYPES = { map: (...a) => (global.StorageService.peekSettings().location_types || ['Other']).map(...a), includes: (v) => (global.StorageService.peekSettings().location_types || []).includes(v) };

  function sourceLabel(loc) {
    const s = loc && loc.source;
    if (s === 'google') return 'Google';
    if (s === 'pin') return 'Pin';
    if (s === 'app') return 'App';
    return 'Saved';
  }

  function actor() {
    const a = global.AuthService.getCurrentAdmin();
    return { name: a ? `${a.first_name} ${a.last_name}`.trim() : 'Admin', id: a && a.id };
  }

  function goAdd(draft) {
    const q = new URLSearchParams();
    if (draft.name) q.set('name', draft.name);
    if (draft.address) q.set('address', draft.address);
    if (draft.city) q.set('city', draft.city);
    const lat = draft.latitude != null ? draft.latitude : draft.lat;
    const lng = draft.longitude != null ? draft.longitude : draft.lng;
    if (lat != null && lat !== '') q.set('lat', String(lat));
    if (lng != null && lng !== '') q.set('lng', String(lng));
    if (draft.type) q.set('type', draft.type);
    if (draft.google_place_id) q.set('gpid', draft.google_place_id);
    if (draft.source) q.set('source', draft.source);
    global.Router.navigate('/locations/add?' + q.toString());
  }

  function openMerge(loc, onDone) {
    const usage = global.PlaceService.usage(loc.id);
    const parts = Object.keys(usage).filter(k => k !== 'total' && usage[k]).map(k => `${usage[k]} ${k}`);
    const { modalEl, modal } = global.UI.showModal({
      title: `Merge ${loc.name} into…`,
      size: 'modal-lg modal-dialog-scrollable',
      bodyHtml: `
        <p class="small" id="locMergeCount">${usage.total} record${usage.total === 1 ? '' : 's'} will move${parts.length ? ' (' + global.UI.esc(parts.join(', ')) + ')' : ''}. ${global.UI.esc(loc.name)} then leaves the list.</p>
        ${global.PlacePicker.html({ name: 'merge_into', label: 'Place to keep', placeholder: 'Search for the place to keep' })}
        <div class="small mt-2">Keeping: <span id="locMergeKeep">—</span></div>
        <div id="locMergeErr" class="text-danger small mt-2 d-none"></div>`,
      footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button type="button" class="btn btn-primary" id="locMergeGo" disabled>Merge</button>`
    });
    let intoId = '';
    global.PlacePicker.bind(modalEl, {
      excludeId: loc.id,
      onChange(id, place) {
        intoId = id || '';
        modalEl.querySelector('#locMergeKeep').textContent = place ? place.name : '—';
        modalEl.querySelector('#locMergeGo').disabled = !intoId;
      }
    });
    modalEl.querySelector('#locMergeGo').addEventListener('click', () => {
      const err = modalEl.querySelector('#locMergeErr');
      const res = global.PlaceService.merge(loc.id, intoId, actor());
      if (!res.ok) { err.textContent = res.error; err.classList.remove('d-none'); return; }
      modal.hide();
      global.UI.toast(`Merged ${loc.name} into ${res.into.name}. ${res.moved} record${res.moved === 1 ? '' : 's'} moved.`);
      if (onDone) onDone();
    });
  }

  // SCREEN 19: Location List
  global.Router.register('/locations', ({ container }) => {
    let state = { query: '', type: 'All', status: 'All', view: 'open', page: 1 };

    function renderList() {
      document.querySelectorAll('.place-picker-menu').forEach(m => m.remove());
      const all = global.StorageService.withNewestFirst(global.StorageService.getAll('locations'));
      const toCheck = global.PlaceService.needsCheck().length;
      const filtered = all.filter(l => {
        const merged = !!l.merged_into_id;
        if (state.view === 'merged') { if (!merged) return false; }
        else if (merged) return false;
        if (state.view === 'check' && !l.needs_check) return false;
        if (state.type !== 'All' && l.type !== state.type) return false;
        if (state.status !== 'All' && l.status !== state.status) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${l.name} ${l.short_code} ${l.alias} ${l.city} ${l.address || ''}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Locations',
          subtitle: 'Work sites, accommodations, airports, hospitals, hotels and suppliers used by routes, timetables and trips.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Locations' }, { label: 'Location list' }],
          actionsHtml: `
            <button type="button" class="btn btn-outline-secondary btn-sm" id="exportLocationsBtn"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/locations/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add location</a>
          `
        })}

        <div class="enterprise-card mb-3 p-3">
          ${global.PlacePicker.html({ name: 'add_place', label: 'Add a place', placeholder: 'Search saved places or Google' })}
          <div class="form-text">A saved place opens for editing. A Google result or a pin opens the form.</div>
        </div>

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="locSearch" class="form-control form-control-sm" placeholder="Name or code" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Type</label>
              <select id="locTypeFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                ${LOCATION_TYPES.map(t => `<option value="${t}" ${state.type === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Status</label>
              <select id="locStatusFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Active" ${state.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${state.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label small fw-semibold" for="locViewFilter">Show</label>
              <select id="locViewFilter" class="form-select form-select-sm">
                <option value="open" ${state.view === 'open' ? 'selected' : ''}>All places</option>
                <option value="check" ${state.view === 'check' ? 'selected' : ''}>To check (${toCheck})</option>
                <option value="merged" ${state.view === 'merged' ? 'selected' : ''}>Merged</option>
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
                  <th>Address</th>
                  <th>Source</th>
                  <th>To check</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(l => {
                  const into = l.merged_into_id ? global.StorageService.getById('locations', l.merged_into_id) : null;
                  return `
                  <tr>
                    <td class="fw-semibold">${global.UI.esc(l.name)}${l.alias ? `<div class="small text-muted">${global.UI.esc(l.alias)}</div>` : ''}${into ? `<div class="small text-muted">merged into <a href="#/locations/edit/${into.id}">${global.UI.esc(into.name)}</a></div>` : ''}</td>
                    <td>${global.UI.esc(l.type)}</td>
                    <td class="small">${global.UI.esc(l.address || '—')}</td>
                    <td>${global.UI.esc(sourceLabel(l))}</td>
                    <td>${l.needs_check ? '<span class="badge bg-warning text-dark">To check</span>' : '—'}</td>
                    <td>${global.UI.statusBadge(l.status)}</td>
                    <td>
                      <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary view-loc-btn" data-id="${l.id}">View</button>
                        ${l.merged_into_id ? '' : `<a href="#/locations/edit/${l.id}" class="btn btn-outline-primary">Edit</a>
                        <button type="button" class="btn btn-outline-secondary loc-merge" data-id="${l.id}">Merge into…</button>
                        <button type="button" class="btn btn-outline-${l.status === 'Active' ? 'danger' : 'success'} toggle-loc-btn" data-id="${l.id}">
                          ${l.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>`}
                      </div>
                    </td>
                  </tr>`;
                }).join('') : `<tr><td colspan="7">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      global.PlacePicker.bind(container, {
        commit: 'draft',
        onChange(id) { if (id) global.Router.navigate('/locations/edit/' + id); },
        onDraft(draft) { goAdd(draft); }
      });

      container.querySelector('#locSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#locTypeFilter').addEventListener('change', e => { state.type = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#locStatusFilter').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#locViewFilter').addEventListener('change', e => { state.view = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#locResetBtn').addEventListener('click', () => { state = { query: '', type: 'All', status: 'All', view: 'open', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(btn => btn.addEventListener('click', () => { state.page = Number(btn.getAttribute('data-page')); renderList(); }));

      container.querySelector('#exportLocationsBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_locations.xlsx', 'Locations', filtered, [
          { label: 'ID', key: 'id' },
          { label: 'Name', key: 'name' },
          { label: 'Type', key: 'type' },
          { label: 'Short Code', key: 'short_code' },
          { label: 'Address', key: 'address' },
          { label: 'City / Area', key: 'city' },
          { label: 'Source', value: r => sourceLabel(r) },
          { label: 'Status', key: 'status' }
        ]);
        global.ActivityLogService.log('Locations', 'Export', `Exported ${filtered.length} location(s)`);
      });

      container.querySelectorAll('.view-loc-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const loc = global.StorageService.getById('locations', btn.getAttribute('data-id'));
          if (!loc) return;
          const into = loc.merged_into_id ? global.StorageService.getById('locations', loc.merged_into_id) : null;
          global.UI.showModal({
            title: `Location — ${loc.name}`,
            bodyHtml: `
              <dl class="row mb-0 small">
                <dt class="col-sm-4">Name</dt><dd class="col-sm-8 fw-semibold">${global.UI.esc(loc.name)}</dd>
                <dt class="col-sm-4">Type</dt><dd class="col-sm-8">${global.UI.esc(loc.type)}</dd>
                <dt class="col-sm-4">Short code</dt><dd class="col-sm-8">${global.UI.esc(loc.short_code || '—')}</dd>
                <dt class="col-sm-4">Alias</dt><dd class="col-sm-8">${global.UI.esc(loc.alias || '—')}</dd>
                <dt class="col-sm-4">City / area</dt><dd class="col-sm-8">${global.UI.esc(loc.city || '—')}</dd>
                <dt class="col-sm-4">Address</dt><dd class="col-sm-8">${global.UI.esc(loc.address || '—')}</dd>
                <dt class="col-sm-4">Source</dt><dd class="col-sm-8">${global.UI.esc(sourceLabel(loc))}</dd>
                <dt class="col-sm-4">To check</dt><dd class="col-sm-8">${loc.needs_check ? 'Yes' : 'No'}</dd>
                <dt class="col-sm-4">Coordinates</dt><dd class="col-sm-8">${loc.latitude !== null && loc.latitude !== undefined && loc.longitude !== null && loc.longitude !== undefined ? `${loc.latitude}, ${loc.longitude}` : '—'}</dd>
                <dt class="col-sm-4">Merged into</dt><dd class="col-sm-8">${into ? `<a href="#/locations/edit/${into.id}">${global.UI.esc(into.name)}</a>` : '—'}</dd>
                <dt class="col-sm-4">Status</dt><dd class="col-sm-8">${global.UI.statusBadge(loc.status)}</dd>
                <dt class="col-sm-4">Notes</dt><dd class="col-sm-8">${global.UI.esc(loc.notes || '—')}</dd>
              </dl>
            `,
            footerHtml: `${loc.merged_into_id ? '' : `<a href="#/locations/edit/${loc.id}" class="btn btn-primary btn-sm" data-bs-dismiss="modal">Edit</a> `}<button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>`
          });
        });
      });

      container.querySelectorAll('.loc-merge').forEach(btn => {
        btn.addEventListener('click', () => {
          const loc = global.StorageService.getById('locations', btn.getAttribute('data-id'));
          if (loc) openMerge(loc, renderList);
        });
      });

      container.querySelectorAll('.toggle-loc-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const loc = global.StorageService.getById('locations', btn.getAttribute('data-id'));
          if (!loc) return;
          if (loc.merged_into_id) {
            const kept = global.StorageService.getById('locations', loc.merged_into_id);
            global.UI.toast(`${loc.name} was merged into ${kept ? kept.name : 'another place'} and cannot be activated.`, 'warning');
            return;
          }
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

  function qget(query, key) {
    if (!query || !query.get) return '';
    return query.get(key) || '';
  }

  // SCREEN 20: Add / Edit Location
  function renderLocationForm({ container, params, query }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('locations', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Location not found.', 'danger');
      global.Router.navigate('/locations');
      return;
    }
    if (existing && existing.merged_into_id) {
      const into = global.StorageService.getById('locations', existing.merged_into_id);
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: existing.name,
          subtitle: 'This place was merged. It stays for old records and cannot be edited or activated.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Locations', hash: '#/locations' }, { label: existing.name }]
        })}
        <div class="enterprise-card p-4">
          <p>merged into ${into ? `<a href="#/locations/edit/${into.id}">${global.UI.esc(into.name)}</a>` : '—'}</p>
          <dl class="row small mb-4">
            <dt class="col-sm-3">Type</dt><dd class="col-sm-9">${global.UI.esc(existing.type)}</dd>
            <dt class="col-sm-3">Address</dt><dd class="col-sm-9">${global.UI.esc(existing.address || '—')}</dd>
            <dt class="col-sm-3">Source</dt><dd class="col-sm-9">${global.UI.esc(sourceLabel(existing))}</dd>
            <dt class="col-sm-3">Status</dt><dd class="col-sm-9">${global.UI.statusBadge(existing.status)}</dd>
          </dl>
          <a href="#/locations" class="btn btn-outline-secondary">Back to locations</a>
        </div>`;
      return;
    }

    const presetType = qget(query, 'type');
    const loc = existing || {
      name: qget(query, 'name'),
      type: presetType && LOCATION_TYPES.includes(presetType) ? presetType : (presetType ? 'Other' : 'Work site'),
      short_code: '',
      alias: '',
      city: qget(query, 'city'),
      status: 'Active',
      address: qget(query, 'address'),
      latitude: qget(query, 'lat'),
      longitude: qget(query, 'lng'),
      notes: ''
    };
    const presetSource = isEdit ? (existing.source || 'seed') : (qget(query, 'source') || 'seed');
    const presetGpid = isEdit ? (existing.google_place_id || '') : qget(query, 'gpid');

    container.innerHTML = `
      ${global.UI.pageHeader({
        title: isEdit ? 'Edit location' : 'Add location',
        subtitle: 'Name + Type combination must be unique. Drag the pin or type the coordinates.',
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
              <input type="number" step="any" min="-90" max="90" class="form-control" id="locLat" value="${loc.latitude !== null && loc.latitude !== undefined && loc.latitude !== '' ? global.UI.esc(loc.latitude) : ''}" placeholder="e.g. 24.9857 (-90 to 90)">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Longitude</label>
              <input type="number" step="any" min="-180" max="180" class="form-control" id="locLng" value="${loc.longitude !== null && loc.longitude !== undefined && loc.longitude !== '' ? global.UI.esc(loc.longitude) : ''}" placeholder="e.g. 55.0273 (-180 to 180)">
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold">Address</label>
              <input type="text" class="form-control" id="locAddress" value="${global.UI.esc(loc.address)}">
            </div>
            <div class="col-12">
              <label class="form-label fw-semibold">Map</label>
              <div id="locMap" class="r7-map"></div>
              <div class="form-text">Drag the pin. Typing the coordinates moves it.</div>
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold">Notes</label>
              <input type="text" class="form-control" id="locNotes" value="${global.UI.esc(loc.notes)}">
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold">Source</label>
              <input type="text" class="form-control" id="locSource" value="${global.UI.esc(sourceLabel({ source: presetSource }))}" readonly>
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            ${existing && existing.needs_check ? `<button type="button" class="btn btn-outline-primary me-auto" id="locMarkChecked">Mark as checked</button>` : ''}
            <a href="#/locations" class="btn btn-outline-secondary">Cancel</a>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>
    `;

    const mapEl = container.querySelector('#locMap');
    const readPair = () => {
      const latRaw = document.getElementById('locLat').value.trim();
      const lngRaw = document.getElementById('locLng').value.trim();
      if (latRaw === '' || lngRaw === '') return null;
      const lat = Number(latRaw);
      const lng = Number(lngRaw);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return { lat, lng };
    };
    const start = readPair();
    let mapApi = null;
    const drawPin = (recenter) => {
      if (!mapApi) return;
      const p = readPair();
      if (!p) { mapApi.setMarkers([]); return; }
      mapApi.setMarkers([{
        id: 'pin', lat: p.lat, lng: p.lng, draggable: true, tone: 'info',
        onDrag(a, b) {
          document.getElementById('locLat').value = Math.round(a * 1e6) / 1e6;
          document.getElementById('locLng').value = Math.round(b * 1e6) / 1e6;
        }
      }]);
      if (recenter) mapApi.map.setView([p.lat, p.lng], Math.max(mapApi.map.getZoom(), 14));
    };
    try {
      mapApi = global.MapUI.create(mapEl, { center: start ? [start.lat, start.lng] : [25.2048, 55.2708], zoom: start ? 14 : 11 });
      drawPin(false);
    } catch (err) {
      mapEl.insertAdjacentHTML('beforeend', '<div class="r7-map-note">Map background needs an internet connection</div>');
    }
    ['locLat', 'locLng'].forEach(id => document.getElementById(id).addEventListener('input', () => drawPin(true)));

    const mark = container.querySelector('#locMarkChecked');
    if (mark && existing) {
      mark.addEventListener('click', () => {
        const res = global.PlaceService.markChecked(existing.id, actor().name);
        if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
        existing.needs_check = false;
        mark.remove();
        global.UI.toast(`${existing.name} marked as checked.`);
      });
    }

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
        notes: document.getElementById('locNotes').value.trim(),
        source: presetSource || 'seed',
        google_place_id: presetGpid || null,
        needs_check: false,
        merged_into_id: existing ? (existing.merged_into_id || null) : null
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
        l.id !== (existing && existing.id) &&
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
