(function (global) {
  'use strict';

  // SCREEN 21: Route List
  global.Router.register('/routes', ({ container }) => {
    let state = { query: '', status: 'All', page: 1 };

    function renderList() {
      const routes = global.StorageService.withNewestFirst(global.StorageService.getAll('routes'));
      const allStops = global.StorageService.getAll('routeStops');
      const filtered = routes.filter(r => {
        if (state.status !== 'All' && r.status !== state.status) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${r.code} ${r.name}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Routes',
          subtitle: 'Route pairs such as LV-2 – MSPV, with pick-up points in order. Times are set in Timetables.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Routes & Timetables' }, { label: 'Route list' }],
          actionsHtml: `
            <button type="button" id="exportRtBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/routes/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add route</a>
          `
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-6">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="rtSearch" class="form-control form-control-sm" placeholder="Code or name" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Status</label>
              <select id="rtStatus" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Active" ${state.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${state.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-md-2">
              <button type="button" id="rtReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Intermediate stops</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(r => {
                  const stops = allStops.filter(s => s.route_id === r.id);
                  return `
                    <tr>
                      <td><code>${global.UI.esc(r.code)}</code></td>
                      <td class="fw-semibold">${global.UI.esc(r.name)}</td>
                      <td>${global.UI.esc(global.StorageService.getLocationName(r.start_location_id))}</td>
                      <td>${global.UI.esc(global.StorageService.getLocationName(r.end_location_id))}</td>
                      <td><span class="badge bg-light text-dark border">${stops.length}</span></td>
                      <td>${global.UI.statusBadge(r.status)}</td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn btn-outline-secondary view-rt-btn" data-id="${r.id}">View</button>
                          <a href="#/routes/edit/${r.id}" class="btn btn-outline-primary">Edit</a>
                          <button type="button" class="btn btn-outline-${r.status === 'Active' ? 'danger' : 'success'} toggle-rt-btn" data-id="${r.id}">
                            ${r.status === 'Active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="7">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#rtSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#rtStatus').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#rtReset').addEventListener('click', () => { state = { query: '', status: 'All', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelector('#exportRtBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_routes.xlsx', 'Routes', filtered, [
          { label: 'Code', key: 'code' },
          { label: 'Name', key: 'name' },
          { label: 'Start', value: r => global.StorageService.getLocationName(r.start_location_id) },
          { label: 'End', value: r => global.StorageService.getLocationName(r.end_location_id) },
          { label: 'Intermediate Stops', value: r => allStops.filter(s => s.route_id === r.id).length },
          { label: 'Status', key: 'status' }
        ]);
      });

      container.querySelectorAll('.view-rt-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const r = global.StorageService.getById('routes', btn.getAttribute('data-id'));
          if (!r) return;
          const stops = allStops.filter(s => s.route_id === r.id).sort((a, b) => a.sequence - b.sequence);
          const chain = [
            `<strong>Start:</strong> ${global.UI.esc(global.StorageService.getLocationName(r.start_location_id))}`,
            ...stops.map(s => `<strong>Stop ${s.sequence}:</strong> ${global.UI.esc(global.StorageService.getLocationName(s.location_id))}`),
            `<strong>End:</strong> ${global.UI.esc(global.StorageService.getLocationName(r.end_location_id))}`
          ];
          global.UI.showModal({
            title: `${r.code} — ${r.name}`,
            bodyHtml: `
              <div class="mb-2">${global.UI.statusBadge(r.status)}</div>
              <div class="p-3 border rounded bg-light-subtle small mb-2">
                ${chain.join(' &rarr; ')}
              </div>
              <div class="small text-muted">Remarks: ${global.UI.esc(r.remarks || '—')}</div>
            `,
            footerHtml: `<a href="#/routes/edit/${r.id}" class="btn btn-primary btn-sm" data-bs-dismiss="modal">Edit</a> <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>`
          });
        });
      });

      container.querySelectorAll('.toggle-rt-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const r = global.StorageService.getById('routes', btn.getAttribute('data-id'));
          if (!r) return;
          const next = r.status === 'Active' ? 'Inactive' : 'Active';
          global.UI.confirmDialog({
            title: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} route`,
            message: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} route ${r.code} (${r.name})?`,
            confirmLabel: next === 'Inactive' ? 'Deactivate' : 'Activate',
            confirmClass: next === 'Inactive' ? 'btn-danger' : 'btn-success',
            onConfirm: () => {
              global.StorageService.update('routes', r.id, { status: next });
              global.ActivityLogService.log('Routes', next === 'Active' ? 'Activate' : 'Deactivate', `${next} route ${r.code}`, 'route', r.id, [{ field: 'Status', previous: r.status, updated: next }]);
              global.UI.toast(`Route ${r.code} set to ${next}.`);
              renderList();
            }
          });
        });
      });
    }

    renderList();
  });

  // SCREEN 22: Add / Edit Route
  function renderRouteForm({ container, params }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('routes', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Route not found.', 'danger');
      global.Router.navigate('/routes');
      return;
    }

    const allRoutes = global.StorageService.getAll('routes');
    const autoCode = `RT${String(allRoutes.length + 1).padStart(3, '0')}`;
    const rt = existing ? { ...existing } : { code: autoCode, name: '', start_location_id: '', end_location_id: '', remarks: '', status: 'Active' };
    let stops = isEdit
      ? global.StorageService.getAll('routeStops').filter(s => s.route_id === existing.id).sort((a, b) => a.sequence - b.sequence).map(s => ({ location_id: s.location_id }))
      : [];

    const activeLocations = global.StorageService.getAll('locations').filter(l => l.status === 'Active');

    function renderForm() {
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: isEdit ? 'Edit route' : 'Add route',
          subtitle: 'Define start/end locations and optional ordered intermediate stops. No times or shift at route level.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Route list', hash: '#/routes' }, { label: isEdit ? 'Edit route' : 'Add route' }]
        })}

        <div class="enterprise-card p-4">
          <div id="rtFormErr" class="alert alert-danger py-2 small d-none"></div>
          <div class="row g-3 mb-4">
            <div class="col-md-2">
              <label class="form-label fw-semibold">Route code</label>
              <input type="text" id="rtCode" class="form-control" value="${global.UI.esc(rt.code)}" readonly>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Name*</label>
              <input type="text" id="rtName" class="form-control" value="${global.UI.esc(rt.name)}" placeholder="e.g. Jebel Ali – ARES">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Start location*</label>
              <select id="rtStart" class="form-select">
                <option value="">Select start...</option>
                ${activeLocations.map(l => `<option value="${l.id}" ${rt.start_location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)} (${l.type})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">End location*</label>
              <select id="rtEnd" class="form-select">
                <option value="">Select end...</option>
                ${activeLocations.map(l => `<option value="${l.id}" ${rt.end_location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)} (${l.type})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-9">
              <label class="form-label fw-semibold">Remarks</label>
              <input type="text" id="rtRemarks" class="form-control" value="${global.UI.esc(rt.remarks)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Status*</label>
              <select id="rtStatusSel" class="form-select">
                <option value="Active" ${rt.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${rt.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
          </div>

          <div class="d-flex justify-content-between align-items-center mb-2">
            <div class="fw-semibold">Intermediate locations (ordered, optional)</div>
            <button type="button" id="addRtStopBtn" class="btn btn-outline-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add stop</button>
          </div>
          <div class="table-responsive border rounded mb-4">
            <table class="table table-enterprise table-sm mb-0">
              <thead><tr><th style="width:60px;">#</th><th>Location</th><th style="width:200px;">Action</th></tr></thead>
              <tbody>
                ${stops.length ? stops.map((s, idx) => `
                  <tr>
                    <td class="fw-semibold">${idx + 1}</td>
                    <td>
                      <select class="form-select form-select-sm rt-stop-loc" data-idx="${idx}">
                        <option value="">Select location...</option>
                        ${activeLocations.map(l => `<option value="${l.id}" ${s.location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)} (${l.type})</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary move-up-btn" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                        <button type="button" class="btn btn-outline-secondary move-dn-btn" data-idx="${idx}" ${idx === stops.length - 1 ? 'disabled' : ''}>&darr;</button>
                        <button type="button" class="btn btn-outline-danger rm-stop-btn" data-idx="${idx}">Remove</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="3" class="text-center text-muted py-3">No intermediate stops added (direct route).</td></tr>`}
              </tbody>
            </table>
          </div>

          <div class="d-flex justify-content-end gap-2">
            <a href="#/routes" class="btn btn-outline-secondary">Cancel</a>
            <button type="button" id="saveRtBtn" class="btn btn-primary">Save</button>
          </div>
        </div>
      `;

      const syncFields = () => {
        rt.name = container.querySelector('#rtName').value;
        rt.start_location_id = container.querySelector('#rtStart').value;
        rt.end_location_id = container.querySelector('#rtEnd').value;
        rt.remarks = container.querySelector('#rtRemarks').value;
        rt.status = container.querySelector('#rtStatusSel').value;
      };

      container.querySelector('#addRtStopBtn').addEventListener('click', () => {
        syncFields();
        stops.push({ location_id: activeLocations[0]?.id || '' });
        renderForm();
      });

      container.querySelectorAll('.rt-stop-loc').forEach(sel => {
        sel.addEventListener('change', e => {
          stops[Number(sel.getAttribute('data-idx'))].location_id = e.target.value;
        });
      });

      container.querySelectorAll('.move-up-btn').forEach(b => {
        b.addEventListener('click', () => {
          syncFields();
          const i = Number(b.getAttribute('data-idx'));
          if (i > 0) { [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]]; renderForm(); }
        });
      });

      container.querySelectorAll('.move-dn-btn').forEach(b => {
        b.addEventListener('click', () => {
          syncFields();
          const i = Number(b.getAttribute('data-idx'));
          if (i < stops.length - 1) { [stops[i + 1], stops[i]] = [stops[i], stops[i + 1]]; renderForm(); }
        });
      });

      container.querySelectorAll('.rm-stop-btn').forEach(b => {
        b.addEventListener('click', () => {
          syncFields();
          const i = Number(b.getAttribute('data-idx'));
          stops.splice(i, 1);
          renderForm();
        });
      });

      container.querySelector('#saveRtBtn').addEventListener('click', () => {
        syncFields();
        const errEl = container.querySelector('#rtFormErr');
        if (!rt.name.trim() || !rt.start_location_id || !rt.end_location_id) {
          errEl.textContent = 'Route Name, Start location, and End location are required.';
          errEl.classList.remove('d-none');
          return;
        }
        if (stops.some(s => !s.location_id)) {
          errEl.textContent = 'Please select a location for every intermediate stop or remove empty rows.';
          errEl.classList.remove('d-none');
          return;
        }

        let targetId;
        if (isEdit) {
          global.StorageService.update('routes', existing.id, rt);
          targetId = existing.id;
          const kept = global.StorageService.getAll('routeStops').filter(s => s.route_id !== targetId);
          global.StorageService.setCollection('routeStops', kept);
        } else {
          const created = global.StorageService.create('routes', rt, 'RT');
          targetId = created.id;
        }

        stops.forEach((s, idx) => {
          global.StorageService.create('routeStops', { route_id: targetId, sequence: idx + 1, location_id: s.location_id }, 'RS');
        });

        global.ActivityLogService.log('Routes', isEdit ? 'Update' : 'Create', `${isEdit ? 'Updated' : 'Created'} route ${rt.code} (${rt.name})`, 'route', targetId, []);
        global.UI.toast(`Route ${rt.code} saved.`);
        global.Router.navigate('/routes');
      });
    }

    renderForm();
  }

  global.Router.register('/routes/add', renderRouteForm);
  global.Router.register('/routes/edit/:id', renderRouteForm);
})(window);
