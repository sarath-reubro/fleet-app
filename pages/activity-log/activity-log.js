(function (global) {
  'use strict';

  function getRelatedRoute(type, id) {
    if (!id) return null;
    switch (type) {
      case 'job': return `#/jobs/detail/${id}`;
      case 'run': return `#/daily-transport/detail/${id}`;
      case 'vehicle': return `#/vehicles/detail/${id}`;
      case 'driver': return `#/drivers/detail/${id}`;
      case 'location': return `#/locations/edit/${id}`;
      case 'route': return `#/routes/edit/${id}`;
      case 'timetable': return `#/timetables/edit/${id}`;
      case 'driverAssignment': return `#/driver-assignments/edit/${id}`;
      case 'document': return `#/documents`;
      default: return null;
    }
  }

  // SCREENS 55 & 55b: Admin Activity Log
  global.Router.register('/activity-log', ({ container }) => {
    let state = { admin: 'All', module: 'All', action: 'All', from: '', to: '', query: '', page: 1 };

    function render() {
      const logs = global.StorageService.getAll('activityLogs').sort((a, b) => (b.time || '').localeCompare(a.time || ''));
      const adminNames = [...new Set(logs.map(l => l.admin_name).filter(Boolean))];
      const modules = [...new Set(logs.map(l => l.module).filter(Boolean))];
      const actions = [...new Set(logs.map(l => l.action).filter(Boolean))];

      const filtered = logs.filter(l => {
        if (state.admin !== 'All' && l.admin_name !== state.admin) return false;
        if (state.module !== 'All' && l.module !== state.module) return false;
        if (state.action !== 'All' && l.action !== state.action) return false;
        if (state.from && l.time.slice(0, 10) < state.from) return false;
        if (state.to && l.time.slice(0, 10) > state.to) return false;
        if (state.query && !`${l.description} ${l.module} ${l.admin_name}`.toLowerCase().includes(state.query.toLowerCase())) return false;
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 10);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Activity log',
          subtitle: 'Who changed what and when, with the old and new values. Passwords are never recorded.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Activity Log' }],
          actionsHtml: `<button type="button" id="exportActBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>`
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Admin</label>
              <select id="actAdmF" class="form-select form-select-sm"><option value="All">All</option>${adminNames.map(a => `<option value="${global.UI.esc(a)}" ${state.admin === a ? 'selected' : ''}>${global.UI.esc(a)}</option>`).join('')}</select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Module</label>
              <select id="actModF" class="form-select form-select-sm"><option value="All">All</option>${modules.map(m => `<option value="${global.UI.esc(m)}" ${state.module === m ? 'selected' : ''}>${global.UI.esc(m)}</option>`).join('')}</select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Action</label>
              <select id="actTypeF" class="form-select form-select-sm"><option value="All">All</option>${actions.map(a => `<option value="${global.UI.esc(a)}" ${state.action === a ? 'selected' : ''}>${global.UI.esc(a)}</option>`).join('')}</select>
            </div>
            <div class="col-md-2"><label class="form-label small fw-semibold">From</label><input type="date" id="actFrom" class="form-control form-control-sm" value="${global.UI.esc(state.from)}"></div>
            <div class="col-md-3"><label class="form-label small fw-semibold">Search</label><input type="text" id="actSearch" class="form-control form-control-sm" placeholder="Description..." value="${global.UI.esc(state.query)}"></div>
            <div class="col-md-1"><button type="button" id="actReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button></div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead><tr><th>Time</th><th>Admin</th><th>Module</th><th>Action</th><th>Description</th><th>Actions</th></tr></thead>
              <tbody>
                ${paged.items.length ? paged.items.map(l => `
                  <tr>
                    <td class="small text-muted">${global.ValidationService.formatDateTimeDisplay(l.time)}</td>
                    <td class="fw-semibold">${global.UI.esc(l.admin_name)}</td>
                    <td>${global.UI.esc(l.module)}</td>
                    <td><span class="badge bg-light text-dark border">${global.UI.esc(l.action)}</span></td>
                    <td>${global.UI.esc(l.description)}</td>
                    <td><button type="button" class="btn btn-sm btn-outline-secondary view-act-btn" data-id="${l.id}">View</button></td>
                  </tr>
                `).join('') : `<tr><td colspan="6">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#actAdmF').addEventListener('change', e => { state.admin = e.target.value; state.page = 1; render(); });
      container.querySelector('#actModF').addEventListener('change', e => { state.module = e.target.value; state.page = 1; render(); });
      container.querySelector('#actTypeF').addEventListener('change', e => { state.action = e.target.value; state.page = 1; render(); });
      container.querySelector('#actFrom').addEventListener('change', e => { state.from = e.target.value; state.page = 1; render(); });
      container.querySelector('#actSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; render(); });
      container.querySelector('#actReset').addEventListener('click', () => { state = { admin: 'All', module: 'All', action: 'All', from: '', to: '', query: '', page: 1 }; render(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); render(); }));

      container.querySelector('#exportActBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_activity_log.xlsx', 'ActivityLog', filtered, [
          { label: 'Time', key: 'time' },
          { label: 'Admin', key: 'admin_name' },
          { label: 'Module', key: 'module' },
          { label: 'Action', key: 'action' },
          { label: 'Description', key: 'description' },
          { label: 'Related Record', key: 'related_id' }
        ]);
      });

      // Screen 55b View Activity Detail Modal
      container.querySelectorAll('.view-act-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const l = logs.find(x => x.id === btn.getAttribute('data-id'));
          if (!l) return;
          const relLink = getRelatedRoute(l.related_type, l.related_id);
          global.UI.showModal({
            title: 'Activity details',
            size: 'modal-lg',
            bodyHtml: `
              <dl class="row small mb-3">
                <dt class="col-4">Admin</dt><dd class="col-8 fw-semibold">${global.UI.esc(l.admin_name)}</dd>
                <dt class="col-4">Module / Action</dt><dd class="col-8">${global.UI.esc(l.module)} &middot; ${global.UI.esc(l.action)}</dd>
                <dt class="col-4">Date / time</dt><dd class="col-8">${global.ValidationService.formatDateTimeDisplay(l.time)}</dd>
                <dt class="col-4">Related record</dt><dd class="col-8">${global.UI.esc(l.related_id || '—')}</dd>
                <dt class="col-4">Description</dt><dd class="col-8">${global.UI.esc(l.description)}</dd>
              </dl>
              <h6 class="fw-bold small">Recorded change</h6>
              <table class="table table-sm table-bordered small mb-0">
                <thead class="table-light"><tr><th>Field</th><th>Previous value</th><th>Updated value</th></tr></thead>
                <tbody>
                  ${(l.changes && l.changes.length)
                    ? l.changes.map(c => `<tr><td>${global.UI.esc(c.field)}</td><td>${global.UI.esc(c.previous)}</td><td class="fw-semibold">${global.UI.esc(c.updated)}</td></tr>`).join('')
                    : '<tr><td colspan="3" class="text-center text-muted">No field-level diff recorded for this event.</td></tr>'}
                </tbody>
              </table>
            `,
            footerHtml: `${relLink ? `<a href="${relLink}" class="btn btn-primary btn-sm" data-bs-dismiss="modal">View related record &rsaquo;</a>` : ''} <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>`
          });
        });
      });
    }

    render();
  });
})(window);
