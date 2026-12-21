(function (global) {
  'use strict';

  // SCREENS 28 & 28b: Employee-Route Mapping (Strictly Read-Only, derived from Timetables)
  global.Router.register('/employee-route-mapping', ({ container }) => {
    let state = { query: '', group: 'All', route: 'All', timetable: 'All', shift: 'All', runType: 'All', page: 1 };

    function deriveMappings() {
      const timetables = global.StorageService.withNewestFirst(global.StorageService.getAll('timetables').filter(t => t.status === 'Active'));
      const routes = global.StorageService.getAll('routes');
      const groups = global.StorageService.getAll('employeeGroups');
      const users = global.StorageService.getAll('users');

      const rows = [];
      for (const tt of timetables) {
        const expanded = global.DailyTransportEngine.expandTimetablePassengers(tt.id, global.StorageService.getRefDate(), { includeAbsent: true }) || [];
        for (const pax of expanded) {
          const usr = users.find(u => u.id === pax.user_id);
          if (!usr) continue;
          const grp = pax.group_id ? groups.find(g => g.id === pax.group_id) : null;
          const rt = routes.find(r => r.id === pax.route_id);
          rows.push({
            user_id: usr.id,
            employee_id: usr.employee_id,
            employee_name: `${usr.first_name} ${usr.last_name}`.trim(),
            group_id: grp ? grp.id : '',
            group_name: grp ? grp.name : 'Individual',
            accommodation: global.StorageService.getLocationName(usr.accommodation_id),
            worksite: global.StorageService.getLocationName(usr.worksite_id),
            shift: usr.shift || '—',
            route_id: rt ? rt.id : '',
            route_name: rt ? rt.name : '—',
            timetable_id: tt.id,
            timetable_code: tt.code,
            timetable_name: tt.name,
            run_type: tt.run_type,
            vehicle_label: global.StorageService.getVehicleLabel(tt.vehicle_id),
            pickup: global.StorageService.getLocationName(pax.pickup_location_id),
            dropoff: global.StorageService.getLocationName(pax.dropoff_location_id),
            pickup_time: pax.pickup_time || '—',
            dropoff_time: pax.dropoff_time || '—'
          });
        }
      }
      return rows;
    }

    function render() {
      const allRows = deriveMappings();
      const groups = global.StorageService.getAll('employeeGroups');
      const routes = global.StorageService.getAll('routes');
      const timetables = global.StorageService.getAll('timetables').filter(t => t.status === 'Active');

      const filtered = allRows.filter(r => {
        if (state.group !== 'All' && r.group_id !== state.group) return false;
        if (state.route !== 'All' && r.route_id !== state.route) return false;
        if (state.timetable !== 'All' && r.timetable_id !== state.timetable) return false;
        if (state.shift !== 'All' && r.shift !== state.shift) return false;
        if (state.runType !== 'All' && r.run_type !== state.runType) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${r.employee_id} ${r.employee_name} ${r.group_name}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 10);
      const employeeCount = global.StorageService.getAll('users').filter(u => u.role === 'Employee').length;
      const emptyCopy = employeeCount === 0 ? 'No employees added. Staff runs work without names.' : 'No passenger mappings match filters.';

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Who travels where',
          subtitle: 'Every employee, the run that carries each person and the pick-up and drop-off, worked out from the timetables. Use it to answer "which bus do I take?".',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Daily Transport' }, { label: 'Employee Route Mapping' }],
          actionsHtml: `<button type="button" id="exportErmBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>`
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Employee / group</label>
              <input type="text" id="ermSearch" class="form-control form-control-sm" placeholder="Name, ID or group" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Group</label>
              <select id="ermGrp" class="form-select form-select-sm">
                <option value="All">All</option>
                ${groups.map(g => `<option value="${g.id}" ${state.group === g.id ? 'selected' : ''}>${global.UI.esc(g.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Route</label>
              <select id="ermRt" class="form-select form-select-sm">
                <option value="All">All</option>
                ${routes.map(r => `<option value="${r.id}" ${state.route === r.id ? 'selected' : ''}>${global.UI.esc(r.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Timetable</label>
              <select id="ermTt" class="form-select form-select-sm">
                <option value="All">All</option>
                ${timetables.map(t => `<option value="${t.id}" ${state.timetable === t.id ? 'selected' : ''}>${global.UI.esc(t.code + ' ' + t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Shift</label>
              <select id="ermShift" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Day" ${state.shift === 'Day' ? 'selected' : ''}>Day</option>
                <option value="Night" ${state.shift === 'Night' ? 'selected' : ''}>Night</option>
              </select>
            </div>
            <div class="col-md-1">
              <button type="button" id="ermReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Group</th>
                  <th>Accommodation &rarr; Work site</th>
                  <th>Shift</th>
                  <th>Route</th>
                  <th>Timetable</th>
                  <th>Pickup Location</th>
                  <th>Pickup Time</th>
                  <th>Drop-off Location</th>
                  <th>Drop-off Time</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(r => `
                  <tr>
                    <td class="fw-semibold">${global.UI.esc(r.employee_name)}<div class="small text-muted">${global.UI.esc(r.employee_id)}</div></td>
                    <td>${global.UI.esc(r.group_name)}</td>
                    <td class="small">${global.UI.esc(r.accommodation)} &rarr; ${global.UI.esc(r.worksite)}</td>
                    <td>${global.UI.esc(r.shift)}</td>
                    <td>${global.UI.esc(r.route_name)}</td>
                    <td><a href="#/timetables/detail/${r.timetable_id}" class="text-decoration-none">${global.UI.esc(r.timetable_code)}</a> <span class="small text-muted">(${global.UI.esc(r.run_type)})</span></td>
                    <td>${global.UI.esc(r.pickup)}</td>
                    <td class="fw-semibold">${global.UI.esc(r.pickup_time)}</td>
                    <td>${global.UI.esc(r.dropoff)}</td>
                    <td class="fw-semibold">${global.UI.esc(r.dropoff_time)}</td>
                  </tr>
                `).join('') : `<tr><td colspan="10">${global.UI.emptyState(emptyCopy)}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#ermSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; render(); });
      container.querySelector('#ermGrp').addEventListener('change', e => { state.group = e.target.value; state.page = 1; render(); });
      container.querySelector('#ermRt').addEventListener('change', e => { state.route = e.target.value; state.page = 1; render(); });
      container.querySelector('#ermTt').addEventListener('change', e => { state.timetable = e.target.value; state.page = 1; render(); });
      container.querySelector('#ermShift').addEventListener('change', e => { state.shift = e.target.value; state.page = 1; render(); });
      container.querySelector('#ermReset').addEventListener('click', () => { state = { query: '', group: 'All', route: 'All', timetable: 'All', shift: 'All', runType: 'All', page: 1 }; render(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); render(); }));

      container.querySelector('#exportErmBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_employee_route_mapping.xlsx', 'Mapping', filtered, [
          { label: 'Employee ID', key: 'employee_id' },
          { label: 'Employee', key: 'employee_name' },
          { label: 'Group', key: 'group_name' },
          { label: 'Route', key: 'route_name' },
          { label: 'Timetable', key: 'timetable_code' },
          { label: 'Pickup Location', key: 'pickup' },
          { label: 'Pickup Time', key: 'pickup_time' },
          { label: 'Drop-off Location', key: 'dropoff' },
          { label: 'Drop-off Time', key: 'dropoff_time' }
        ]);
      });
    }

    render();
  });
})(window);
