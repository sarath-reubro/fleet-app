(function (global) {
  'use strict';

  const ROLES = ['Employee', 'Department Head', 'Driver', 'Production Manager', 'Management']; // v1.1: Department Head added
  const APP_ROLES = ['Production Manager', 'Department Head', 'Driver', 'Management'];
  // v1.1: employees are records without a login (email optional, app_access false); every other role logs in to the app.
  const deptIdFor = (name) => { const n = String(name || '').trim().toLowerCase(); const d = n ? global.StorageService.peek('departments').find(x => !x.is_system && x.name.toLowerCase() === n) : null; return d ? d.id : null; };
  const USER_STATUSES = ['Active', 'Inactive', 'Suspended', 'Resigned', 'Terminated'];
  const SHIFTS = ['Day', 'Night', 'General'];
  const driverTypes = () => (global.StorageService.peekSettings().driver_types || []).map(t => t.name);
  const RELATIONSHIPS = ['Spouse', 'Parent', 'Sibling', 'Friend', 'Other'];

  // Shared helper for flagging future driver duties when deactivated or restricted (Screen 13 / 18)
  function flagFutureDriverDutiesUnassigned(driverId, reasonLabel) {
    const refDate = global.StorageService.getRefDate();
    let affectedCount = 0;

    // Staff runs follow the rota by themselves: an inactive or restricted driver is skipped and the run shows "Needs driver".
    affectedCount += global.StorageService.peek('dailyTransportRuns').filter(r => r.driver_id === driverId && r.date >= refDate && ['Assigned', 'Unassigned'].includes(r.status)).length;

    const jobs = global.StorageService.getAll('jobs').filter(j =>
      j.driver_id === driverId && j.date >= refDate && !['Completed', 'Cancelled'].includes(j.status)
    );
    jobs.forEach(j => {
      global.StorageService.update('jobs', j.id, { driver_id: null, status: 'Pending Assignment' });
      global.StorageService.create('jobStatusLogs', {
        job_id: j.id,
        time: global.StorageService.nowTimestamp(),
        event: `Driver unassigned (${reasonLabel}) — flagged for reassignment`
      }, 'JSL');
      affectedCount++;
    });

    return affectedCount;
  }

  function countDriverFutureConflicts(driverId) {
    const refDate = global.StorageService.getRefDate();
    const assignments = global.StorageService.getAll('driverAssignments').filter(a => a.driver_id === driverId && a.status === 'Published' && a.to_date >= refDate).length;
    const onCall = global.StorageService.getAll('emergencyOnCallRosters').filter(o => o.driver_id === driverId && o.status === 'Active' && o.date >= refDate).length;
    return { assignments, onCall };
  }

  // SCREEN 13: Account Action Dialogs
  function openDeactivateDialog(user, onDone) {
    const drv = user.role === 'Driver' ? global.StorageService.getAll('driverProfiles').find(d => d.user_id === user.id) : null;
    const conflicts = drv ? countDriverFutureConflicts(drv.id) : { assignments: 0, onCall: 0 };
    const warningHtml = drv && (conflicts.assignments > 0 || conflicts.onCall > 0)
      ? `<i class="bi bi-exclamation-triangle me-1"></i> ${user.first_name} has <strong>${conflicts.assignments}</strong> published assignment(s) and <strong>${conflicts.onCall}</strong> on-call duty(ies). They stay in history and future runs/jobs are flagged <strong>Unassigned</strong> for reassignment — nothing is deleted.`
      : '';

    const bodyHtml = `
      ${warningHtml ? `<div class="alert alert-warning small">${warningHtml}</div>` : ''}
      <div class="mb-3">
        <label class="form-label fw-semibold">User</label>
        <input type="text" class="form-control" value="${global.UI.esc(user.first_name + ' ' + user.last_name)} (${global.UI.esc(user.role)})" readonly>
      </div>
      <div class="mb-3">
        <label class="form-label fw-semibold">New status*</label>
        <select id="deactStatus" class="form-select">
          ${USER_STATUSES.map(s => `<option value="${s}" ${s === 'Inactive' ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="mb-3">
        <label class="form-label fw-semibold">Reason*</label>
        <textarea id="deactReason" class="form-control" rows="2" placeholder="Enter reason (e.g., Resigned on 30 Nov 2026)"></textarea>
        <div id="deactErr" class="text-danger small mt-1 d-none">Reason is required.</div>
      </div>
      <div class="form-check">
        <input class="form-check-input" type="checkbox" id="deactRevoke" checked>
        <label class="form-check-label small" for="deactRevoke">Sign out and deactivate app sessions &amp; push devices</label>
      </div>
    `;
    const { modalEl, modal } = global.UI.showModal({
      title: 'Change user status / Deactivate user',
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
        <button type="button" id="deactSubmit" class="btn btn-danger">Update status</button>
      `
    });
    modalEl.querySelector('#deactSubmit').addEventListener('click', () => {
      const newStatus = modalEl.querySelector('#deactStatus').value;
      const reason = modalEl.querySelector('#deactReason').value.trim();
      if (!reason) {
        modalEl.querySelector('#deactErr').classList.remove('d-none');
        return;
      }
      global.StorageService.update('users', user.id, { status: newStatus });
      if (drv && newStatus !== 'Active') {
        flagFutureDriverDutiesUnassigned(drv.id, `User status: ${newStatus}`);
      }
      global.ActivityLogService.log('Users', newStatus === 'Active' ? 'Activate' : 'Deactivate', `Changed ${user.first_name} ${user.last_name} status to ${newStatus}`, 'user', user.id, [
        { field: 'Status', previous: user.status, updated: newStatus },
        { field: 'Reason', previous: '—', updated: reason }
      ]);
      modal.hide();
      global.UI.toast(`User status updated to ${newStatus}.`);
      if (onDone) onDone();
    });
  }

  function openCredentialsDialog(user) {
    if (!user.email || user.app_access === false) { global.UI.toast(`${user.first_name} has no app login. Employees are records only in v1.1.`, 'warning'); return; }
    const isFirst = !!user.must_change_password;
    const bodyHtml = `
      <div class="mb-3">
        <label class="form-label fw-semibold">User</label>
        <input type="text" class="form-control" value="${global.UI.esc(user.first_name + ' ' + user.last_name)} (${global.UI.esc(user.email)})" readonly>
      </div>
      <div class="mb-3">
        <label class="form-label fw-semibold">Action*</label>
        <select id="credAction" class="form-select">
          ${isFirst ? `<option value="resend">Resend credentials (first login only)</option>` : ''}
          <option value="reset" ${!isFirst ? 'selected' : ''}>Send password reset instructions</option>
        </select>
      </div>
      <div class="small text-muted">Prototype notice: No actual email is sent. Action is recorded in the Activity Log.</div>
    `;
    const { modalEl, modal } = global.UI.showModal({
      title: 'Resend credentials / reset password',
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
        <button type="button" id="credSubmit" class="btn btn-primary">Send</button>
      `
    });
    modalEl.querySelector('#credSubmit').addEventListener('click', () => {
      const act = modalEl.querySelector('#credAction').value;
      global.ActivityLogService.log('Users', 'Update', `${act === 'resend' ? 'Resent temporary credentials' : 'Sent password reset instructions'} to ${user.email}`, 'user', user.id, []);
      modal.hide();
      global.UI.toast(`Simulated ${act === 'resend' ? 'credentials' : 'password reset'} sent to ${user.email}.`);
    });
  }

  function shownDesignation(u) {
    const d = String(u.designation || '').trim();
    return d || u.role || '—';
  }

  function openAbsenceDialog(user, onDone) {
    const abs = global.StorageService.peek('employeeAbsences').filter(a => a.user_id === user.id && a.status !== 'Cancelled');
    const viewM = global.UI.showModal({
      title: `Not travelling — ${user.first_name} ${user.last_name}`.trim(),
      bodyHtml: `
        <p class="small">This person is left off the chart and the driver's list on these days.</p>
        <div class="mb-3">${abs.map(a => `<div class="d-flex justify-content-between gap-2 border-bottom py-1 small"><span>${absenceSpan(a)}: ${global.UI.esc(a.reason)}</span><button type="button" class="btn btn-link btn-sm p-0 abs-cancel" data-id="${a.id}">remove</button></div>`).join('') || '<div class="small text-muted mb-2">Travels every working day.</div>'}</div>
        <div class="row g-2">
          <div class="col-4"><label class="form-label small" for="absFrom">From</label><input type="date" id="absFrom" class="form-control form-control-sm" value="${global.StorageService.getRefDate()}"></div>
          <div class="col-4"><label class="form-label small" for="absTo">To</label><input type="date" id="absTo" class="form-control form-control-sm" value="${global.StorageService.getRefDate()}"></div>
          <div class="col-4"><label class="form-label small" for="absWhy">Reason</label><input type="text" id="absWhy" class="form-control form-control-sm" placeholder="Home visit"></div>
        </div>`,
      footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Close</button><button type="button" class="btn btn-primary" id="absSave">Save</button>`
    });
    viewM.modalEl.querySelector('#absSave').addEventListener('click', () => {
      const f = viewM.modalEl.querySelector('#absFrom').value;
      const t = viewM.modalEl.querySelector('#absTo').value;
      const why = viewM.modalEl.querySelector('#absWhy').value.trim();
      if (!f || !t || t < f || !why) { global.UI.toast('Enter the dates and a reason.', 'danger'); return; }
      global.StorageService.create('employeeAbsences', { user_id: user.id, from_date: f, to_date: t, reason: why, status: 'Active', created_by: 'Admin' }, 'ABS');
      global.DailyTransportEngine.syncFutureRuns();
      global.ActivityLogService.log('Users', 'Update', `${user.first_name} ${user.last_name} not travelling ${f} to ${t}: ${why}`, 'user', user.id, []);
      viewM.modal.hide();
      global.UI.toast(absenceToast(user.first_name, f, t));
      if (onDone) onDone();
    });
    viewM.modalEl.querySelectorAll('.abs-cancel').forEach(b => b.addEventListener('click', () => {
      global.StorageService.update('employeeAbsences', b.dataset.id, { status: 'Cancelled' });
      global.DailyTransportEngine.syncFutureRuns();
      viewM.modal.hide();
      global.UI.toast('Removed. This person is back on the transport chart.');
      if (onDone) onDone();
    }));
  }

  function dayLabel(iso) {
    const short = global.ValidationService.formatDayShort(iso);
    const year = String(iso || '').slice(0, 4);
    if (!iso || short === '—') return short;
    return `${short} ${year}`;
  }
  function absenceSpan(a) {
    if (a.from_date === a.to_date) return dayLabel(a.from_date);
    return `${dayLabel(a.from_date)} – ${dayLabel(a.to_date)}`;
  }
  function absenceToast(name, from, to) {
    if (from === to) return `${name} is off the transport chart on ${dayLabel(from)}.`;
    return `${name} is off the transport chart from ${dayLabel(from)} to ${dayLabel(to)}.`;
  }
  function absenceText(userId) {
    const abs = global.StorageService.peek('employeeAbsences').filter(a => a.user_id === userId && a.status !== 'Cancelled');
    if (!abs.length) return '—';
    return abs.map(absenceSpan).join(', ');
  }

  // App users (#/users) and employees (#/employees). #/users?transport=unmapped still lists staff on no run, including employees.
  function renderPeopleList({ container, query, path }) {
    const mode = path === '/employees' ? 'employees' : ((query && query.get('transport')) === 'unmapped' ? 'unmapped' : 'app');
    let state = { query: '', role: 'All', department: 'All', status: 'All', page: 1, unmapped: mode === 'unmapped' };
    function onNoRun(u) {
      if (!global.StorageService.roleCan(u.role, 'own_transport') || u.status !== 'Active' || !u.transport_required) return false;
      const activeTts = new Set(global.StorageService.peek('timetables').filter(t => t.status === 'Active').map(t => t.id));
      const tp = global.StorageService.peek('timetablePassengers').filter(p => activeTts.has(p.timetable_id));
      if (tp.some(p => p.user_id === u.id)) return false;
      const grp = global.StorageService.getUserGroup(u.id);
      return !(grp && tp.some(p => p.group_id === grp.id));
    }

    function renderList() {
      const users = global.StorageService.withNewestFirst(global.StorageService.getAll('users'));
      const groups = global.StorageService.getAll('employeeGroups');

      const employeeCount = users.filter(u => u.role === 'Employee').length;
      const filtered = users.filter(u => {
        if (mode === 'employees' && u.role !== 'Employee') return false;
        if (mode === 'app' && u.role === 'Employee') return false;
        if (mode !== 'employees' && state.role !== 'All' && u.role !== state.role) return false;
        if (state.unmapped && !onNoRun(u)) return false;
        if (state.status !== 'All' && u.status !== state.status) return false;
        if (state.department !== 'All' && u.department_id !== state.department) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${u.employee_id} ${u.first_name} ${u.last_name} ${u.email || ''}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: mode === 'employees' ? 'Employees' : (state.unmapped ? 'Employees not on any run' : 'App users'),
          subtitle: mode === 'employees' ? 'Passenger records. They do not sign in.' : (state.unmapped ? 'These people need transport but are not in a group or timetable yet. Add them to an employee group that a timetable carries.' : 'Production managers, department heads, drivers and management.'),
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: mode === 'employees' ? 'Employees' : 'App users' }],
          actionsHtml: `
            <a href="${mode === 'employees' ? '#/employees/import' : '#/users/import'}" class="btn btn-outline-secondary btn-sm"><i class="bi bi-upload me-1"></i>Import</a>
            <button type="button" id="exportUsersBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="${mode === 'employees' ? '#/employees/add' : '#/users/add'}" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add</a>
          `
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="usrSearch" class="form-control form-control-sm" placeholder="Name, email or employee ID" value="${global.UI.esc(state.query)}">
            </div>
            ${mode === 'employees' ? '' : `<div class="col-md-2">
              <label class="form-label small fw-semibold">Role</label>
              <select id="usrRole" class="form-select form-select-sm">
                <option value="All">All</option>
                ${APP_ROLES.map(r => `<option value="${r}" ${state.role === r ? 'selected' : ''}>${r}</option>`).join('')}
              </select>
            </div>`}
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Department</label>
              <select id="usrDeptFilter" class="form-select form-select-sm">
                <option value="All">All</option>
                ${global.RequestService.departments({ includeGeneral: false, includeInactive: true }).map(d => `<option value="${d.id}" ${state.department === d.id ? 'selected' : ''}>${global.UI.esc(d.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Status</label>
              <select id="usrStatus" class="form-select form-select-sm">
                <option value="All">All</option>
                ${USER_STATUSES.map(s => `<option value="${s}" ${state.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-1">
              <button type="button" id="usrReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
            ${mode === 'employees' ? `<div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="usrUnmapped" ${state.unmapped ? 'checked' : ''}><label class="form-check-label small" for="usrUnmapped">Only employees who need transport but are on no run</label></div></div>` : ''}
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise ${mode === 'employees' ? 'r7-emp-table' : ''}">
              <thead>
                <tr>
                  ${mode === 'employees' ? `
                    <th>Name</th><th>Employee ID</th><th>Department</th><th>Phone</th><th>Accommodation → site</th><th>Shift and group</th><th>Transport required</th><th>Not travelling</th><th></th>
                  ` : `
                    <th>Employee ID</th><th>Name</th><th>Department</th><th>Role</th><th>Email</th><th>Phone</th><th>Status</th><th></th>
                  `}
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(u => {
                  const full = `${u.first_name} ${u.last_name}`.trim();
                  const grp = global.StorageService.getUserGroup(u.id);
                  const editHash = u.role === 'Employee' ? `#/employees/edit/${u.id}` : `#/users/edit/${u.id}`;
                  const actions = `
                    <div class="dropdown">
                      <button class="btn btn-sm btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown">Actions</button>
                      <ul class="dropdown-menu dropdown-menu-end shadow-sm small">
                        <li><button class="dropdown-item view-usr-btn" data-id="${u.id}"><i class="bi bi-eye me-2"></i>View</button></li>
                        <li><a class="dropdown-item" href="${editHash}"><i class="bi bi-pencil me-2"></i>Edit</a></li>
                        <li><a class="dropdown-item" href="${u.role === 'Employee' ? '#/employees/detail/' + u.id : '#/users/detail/' + u.id}">Details</a></li>
                        ${u.role === 'Employee' ? `<li><button class="dropdown-item abs-usr-btn" data-id="${u.id}"><i class="bi bi-calendar-x me-2"></i>Not travelling</button></li>` : ''}
                        ${u.role !== 'Employee' ? `<li><button class="dropdown-item cred-usr-btn" data-id="${u.id}"><i class="bi bi-envelope me-2"></i>${u.must_change_password ? 'Resend credentials' : 'Reset password'}</button></li>` : ''}
                        ${u.role !== 'Employee' && u.locked_until ? `<li><button class="dropdown-item unlock-usr-btn" data-id="${u.id}"><i class="bi bi-unlock me-2"></i>Unlock account</button></li>` : ''}
                        <li><hr class="dropdown-divider"></li>
                        <li><button class="dropdown-item text-danger deact-usr-btn" data-id="${u.id}"><i class="bi bi-slash-circle me-2"></i>Change status / Deactivate</button></li>
                      </ul>
                    </div>`;
                  if (mode === 'employees') {
                    const accom = global.StorageService.getLocationName(u.accommodation_id) || '—';
                    const site = global.StorageService.getLocationName(u.worksite_id) || '—';
                    return `<tr>
                      <td class="fw-semibold">${global.UI.esc(full)}</td>
                      <td class="r7-empid"><code>${global.UI.esc(u.employee_id || '—')}</code></td>
                      <td>${global.UI.esc(u.department || global.UI.departmentName(u.department_id))}</td>
                      <td class="r7-phone">${global.UI.esc(u.phone || '—')}</td>
                      <td class="r7-route">${global.UI.esc(accom)} → ${global.UI.esc(site)}</td>
                      <td><div>${global.UI.esc(u.shift || '—')}</div><div class="r7-sub">${grp ? global.UI.esc(grp.name) : '—'}</div></td>
                      <td>${u.transport_required ? 'Yes' : 'No'}</td>
                      <td class="r7-abs">${global.UI.esc(absenceText(u.id))}</td>
                      <td>${actions}</td>
                    </tr>`;
                  }
                  return `<tr>
                    <td><code>${global.UI.esc(u.employee_id || '—')}</code></td>
                    <td class="fw-semibold">${global.UI.esc(full)}</td>
                    <td>${global.UI.esc(u.department || global.UI.departmentName(u.department_id))}</td>
                    <td>${global.UI.esc(u.role)}</td>
                    <td>${global.UI.esc(u.email || '—')}</td>
                    <td>${global.UI.esc(u.phone || '—')}</td>
                    <td>${global.UI.statusBadge(u.status)}</td>
                    <td>${actions}</td>
                  </tr>`;
                }).join('') : `<tr><td colspan="${mode === 'employees' ? 11 : 8}">${global.UI.emptyState(mode === 'employees' && employeeCount === 0 ? 'No employees added. Staff runs work without names.' : 'No records match the current filters.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#usrSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#usrRole')?.addEventListener('change', e => { state.role = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#usrDeptFilter').addEventListener('change', e => { state.department = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#usrStatus').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#usrUnmapped')?.addEventListener('change', e => { state.unmapped = e.target.checked; state.page = 1; renderList(); });
      container.querySelector('#usrReset').addEventListener('click', () => { state = { query: '', role: 'All', department: 'All', status: 'All', page: 1, unmapped: false }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelector('#exportUsersBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_users.xlsx', 'Users', filtered, [
          { label: 'Employee ID', key: 'employee_id' },
          { label: 'First Name', key: 'first_name' },
          { label: 'Last Name', key: 'last_name' },
          { label: 'Email', key: 'email' },
          { label: 'Role', key: 'role' },
          { label: 'Group', value: r => global.StorageService.getUserGroup(r.id)?.name || '' },
          { label: 'Phone', key: 'phone' },
          { label: 'Status', key: 'status' }
        ]);
        global.ActivityLogService.log('Users', 'Export', `Exported ${filtered.length} user(s)`);
      });

      container.querySelectorAll('.view-usr-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = global.StorageService.getById('users', btn.getAttribute('data-id'));
          if (!u) return;
          const grp = global.StorageService.getUserGroup(u.id);
          const drv = u.role === 'Driver' ? global.StorageService.getAll('driverProfiles').find(d => d.user_id === u.id) : null;
          const viewM = global.UI.showModal({
            title: `${u.first_name} ${u.last_name}`.trim() + ` (${u.role})`,
            size: 'modal-lg',
            bodyHtml: `
              <dl class="row small mb-0">
                <dt class="col-sm-4">Employee ID</dt><dd class="col-sm-8">${global.UI.esc(u.employee_id || '—')}</dd>
                <dt class="col-sm-4">Email</dt><dd class="col-sm-8">${global.UI.esc(u.email)}</dd>
                <dt class="col-sm-4">Phone</dt><dd class="col-sm-8">${global.UI.esc(u.phone || '—')}</dd>
                <dt class="col-sm-4">Department / Designation</dt><dd class="col-sm-8">${global.UI.esc(u.department || global.UI.departmentName(u.department_id))} / ${global.UI.esc(shownDesignation(u))}</dd>
                <dt class="col-sm-4">Status</dt><dd class="col-sm-8">${global.UI.statusBadge(u.status)}</dd>
                ${global.StorageService.roleCan(u.role, 'own_transport') ? `
                  <dt class="col-sm-4">Transportation required</dt><dd class="col-sm-8">${u.transport_required ? 'Yes' : 'No'}</dd>
                  ${u.transport_required ? `
                    <dt class="col-sm-4">Accommodation / Worksite / Shift</dt>
                    <dd class="col-sm-8">${global.UI.esc(global.StorageService.getLocationName(u.accommodation_id))} &rarr; ${global.UI.esc(global.StorageService.getLocationName(u.worksite_id))} (${global.UI.esc(u.shift)})</dd>
                    <dt class="col-sm-4">Employee group</dt><dd class="col-sm-8">${grp ? global.UI.esc(grp.name) : 'Unassigned'}</dd>
                  ` : ''}
                  ${u.transport_required ? `<dt class="col-sm-4">Not travelling</dt><dd class="col-sm-8">${global.StorageService.peek('employeeAbsences').filter(a => a.user_id === u.id && a.status !== 'Cancelled').map(a => `${absenceSpan(a)}: ${global.UI.esc(a.reason)} <button type="button" class="btn btn-link btn-sm p-0 ms-1 abs-cancel" data-id="${a.id}">remove</button>`).join('<br>') || 'Travels every working day'}
                    <div class="mt-2 p-2 border rounded bg-light-subtle"><div class="small fw-semibold mb-1">Mark as not travelling (leave, home visit, sick)</div>
                      <div class="row g-1"><div class="col-4"><input type="date" id="absFrom" class="form-control form-control-sm" value="${global.StorageService.getRefDate()}"></div><div class="col-4"><input type="date" id="absTo" class="form-control form-control-sm" value="${global.StorageService.getRefDate()}"></div><div class="col-4"><input type="text" id="absWhy" class="form-control form-control-sm" placeholder="Reason"></div></div>
                      <button type="button" id="absSave" class="btn btn-sm btn-outline-primary mt-1">Save</button><span class="small text-muted ms-2">This person is left off the chart and the driver's list on these days.</span></div></dd>` : ''}
                ` : ''}
                ${u.role !== 'Employee' && global.StorageService.roleCan(u.role, 'request_vehicle') ? `<dt class="col-sm-4">Can request vehicle</dt><dd class="col-sm-8">${u.can_request_vehicle ? 'Enabled' : 'Disabled'}</dd>` : ''}
                ${drv ? `
                  <dt class="col-sm-12 mt-2 border-top pt-2 fw-bold text-primary">Driver Profile</dt>
                  <dt class="col-sm-4">Driver type</dt><dd class="col-sm-8">${global.UI.esc(drv.driver_type)}</dd>
                  <dt class="col-sm-4">Licence</dt><dd class="col-sm-8">${global.UI.esc(drv.licence_number)} (${global.UI.esc((drv.licence_categories || []).join(', '))}) &middot; Expires ${global.ValidationService.formatDateDisplay(drv.licence_expiry_date)}</dd>
                  <dt class="col-sm-4">Restricted</dt><dd class="col-sm-8">${drv.is_restricted ? 'Yes: ' + global.UI.esc(drv.restriction_reason) : 'No'}</dd>
                ` : ''}
              </dl>
            `,
            footerHtml: `
              ${drv ? `<a href="#/drivers/detail/${drv.id}" class="btn btn-outline-primary btn-sm" data-bs-dismiss="modal">Open driver page</a>` : ''}
              <a href="#/users/edit/${u.id}" class="btn btn-primary btn-sm" data-bs-dismiss="modal">Edit</a>
              <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
            `
          });
          viewM.modalEl.querySelector('#absSave')?.addEventListener('click', () => {
            const f = viewM.modalEl.querySelector('#absFrom').value;
            const t = viewM.modalEl.querySelector('#absTo').value;
            const why = viewM.modalEl.querySelector('#absWhy').value.trim();
            if (!f || !t || t < f || !why) { global.UI.toast('Enter the dates and a reason.', 'danger'); return; }
            global.StorageService.create('employeeAbsences', { user_id: u.id, from_date: f, to_date: t, reason: why, status: 'Active', created_by: 'Admin' }, 'ABS');
            global.DailyTransportEngine.syncFutureRuns();
            global.ActivityLogService.log('Users', 'Update', `${u.first_name} ${u.last_name} not travelling ${f} to ${t}: ${why}`, 'user', u.id, []);
            viewM.modal.hide();
            global.UI.toast(absenceToast(u.first_name, f, t));
          });
          viewM.modalEl.querySelectorAll('.abs-cancel').forEach(b => b.addEventListener('click', () => {
            global.StorageService.update('employeeAbsences', b.dataset.id, { status: 'Cancelled' });
            global.DailyTransportEngine.syncFutureRuns();
            viewM.modal.hide();
            global.UI.toast('Removed. This person is back on the transport chart.');
          }));
        });
      });

      container.querySelectorAll('.cred-usr-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = global.StorageService.getById('users', btn.getAttribute('data-id'));
          if (u) openCredentialsDialog(u);
        });
      });

      container.querySelectorAll('.unlock-usr-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = global.StorageService.getById('users', btn.getAttribute('data-id'));
          if (!u) return;
          global.UI.confirmDialog({
            title: 'Unlock account',
            message: `Clear failed login attempts and unlock ${u.first_name} ${u.last_name}?`,
            confirmLabel: 'Unlock now',
            confirmClass: 'btn-warning',
            onConfirm: () => {
              global.StorageService.update('users', u.id, { failed_login_attempts: 0, locked_until: null });
              global.ActivityLogService.log('Users', 'Update', `Unlocked user ${u.email}`, 'user', u.id, []);
              global.UI.toast('User account unlocked.');
              renderList();
            }
          });
        });
      });

      container.querySelectorAll('.deact-usr-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = global.StorageService.getById('users', btn.getAttribute('data-id'));
          if (u) openDeactivateDialog(u, renderList);
        });
      });
      container.querySelectorAll('.abs-usr-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = global.StorageService.getById('users', btn.getAttribute('data-id'));
          if (u) openAbsenceDialog(u, renderList);
        });
      });
    }

    renderList();
  }
  global.Router.register('/users', renderPeopleList);
  global.Router.register('/employees', renderPeopleList);

  // SCREEN 07: Add / Edit User (handles Employee, Driver, Prod Manager, Management)
  function renderUserForm({ container, params, query, path }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('users', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('User not found.', 'danger');
      global.Router.navigate('/users');
      return;
    }

    const asEmployee = existing ? existing.role === 'Employee' : (path === '/employees/add' || (query && query.get('role') === 'Employee'));
    const defaultRole = asEmployee ? 'Employee' : ((query && query.get('role') && APP_ROLES.includes(query.get('role'))) ? query.get('role') : 'Production Manager');
    const usr = existing || {
      role: defaultRole,
      first_name: '', last_name: '', employee_id: '', email: '', phone: '',
      department: '', designation: '', status: 'Active', photo: null,
      transport_required: true, accommodation_id: '', worksite_id: '', shift: 'Day',
      can_request_vehicle: false
    };
    const existingDrv = isEdit && usr.role === 'Driver'
      ? global.StorageService.getAll('driverProfiles').find(d => d.user_id === usr.id)
      : null;
    const drv = existingDrv || {
      driver_type: 'Permanent', nationality: '', dob: '', passport_number: '', duty_start: '07:00', duty_end: '16:00', weekly_off_days: [7], base_site_id: (global.StorageService.getSites()[0] || {}).id || null, assigned_vehicle_ids: [],
      blood_group: '', emergency_contact_name: '', emergency_phone: '', emergency_email: '',
      emergency_relationship: 'Spouse', licence_number: '', licence_issue_date: '', licence_expiry_date: '',
      licence_categories: ['Light'], licence_copy: null, licence_notes: '', is_restricted: false, restriction_reason: ''
    };

    const accommodations = global.StorageService.getAll('locations').filter(l => l.status === 'Active' && l.type === 'Accommodation');
    const worksites = global.StorageService.getAll('locations').filter(l => l.status === 'Active' && l.type === 'Work site');
    const allCats = global.StorageService.getAll('licenceCategories');

    container.innerHTML = `
      ${global.UI.pageHeader({
        title: asEmployee ? (isEdit ? 'Edit employee' : 'Add employee') : (isEdit ? 'Edit app user' : 'Add app user'),
        subtitle: asEmployee ? 'A passenger record. No login, and no email is required.' : 'The form shows the fields for the role you choose. Drivers also get licence and work-pattern details.',
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: asEmployee ? 'Employees' : 'App users', hash: asEmployee ? '#/employees' : '#/users' }, { label: isEdit ? 'Edit' : 'Add' }]
      })}

      <div class="enterprise-card p-4">
        <div id="usrFormErr" class="alert alert-danger py-2 small d-none"></div>
        <form id="usrForm" novalidate>
          <div class="section-header-bar">01 &nbsp; Common details &mdash; all roles</div>
          <div class="row g-3 mb-4">
            <div class="col-md-3 ${asEmployee ? 'd-none' : ''}" id="usrRoleWrap">
              <label class="form-label fw-semibold" for="usrRoleSel">Role*</label>
              ${asEmployee
                ? `<input type="hidden" id="usrRoleSel" value="Employee">`
                : `<select class="form-select" id="usrRoleSel" ${isEdit ? 'disabled' : ''}>${APP_ROLES.map(r => `<option value="${r}" ${usr.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select>`}
            </div>
            ${isEdit && asEmployee ? `<div class="col-12"><button type="button" class="btn btn-outline-primary btn-sm" id="usrMakeApp">Give an app login</button><div id="usrMakeAppBox" class="border rounded p-3 mt-2 d-none"><div class="small mb-2">This person will sign in to the app. Choose a role. Email below becomes required.</div><label class="form-label fw-semibold" for="usrConvertRole">Role*</label><select id="usrConvertRole" class="form-select">${APP_ROLES.map(r => `<option value="${r}">${r}</option>`).join('')}</select></div></div>` : ''}
            ${isEdit && !asEmployee ? `<div class="col-12"><button type="button" class="btn btn-outline-secondary btn-sm" id="usrMakeEmp">Turn into an employee record</button><div id="usrMakeEmpNote" class="small text-muted mt-1 d-none">This person will no longer sign in. The record stays.</div></div>` : ''}
            <div class="col-md-3">
              <label class="form-label fw-semibold">First name*</label>
              <input type="text" class="form-control" id="usrFirst" value="${global.UI.esc(usr.first_name)}" required>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Last name</label>
              <input type="text" class="form-control" id="usrLast" value="${global.UI.esc(usr.last_name)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" id="empIdLabel">Employee ID</label>
              <input type="text" class="form-control" id="usrEmpId" value="${global.UI.esc(usr.employee_id)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold" for="usrEmail">Email <span class="small text-muted fw-normal">(needed for an app login; employees have none)</span></label>
              <input type="email" class="form-control" id="usrEmail" value="${global.UI.esc(usr.email)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" id="phoneLabel">Phone</label>
              <input type="text" class="form-control" id="usrPhone" value="${global.UI.esc(usr.phone)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold" for="usrDept" id="deptLabel">Department</label>
              ${global.UI.departmentSelect({ id: 'usrDept', name: 'usrDept', value: usr.department || '', valueKey: 'name', includeGeneral: false, placeholder: '—' })}
              <div id="usrDeptErr" class="text-danger small mt-1 d-none"></div>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Designation</label>
              <input type="text" class="form-control" id="usrDesig" value="${global.UI.esc(usr.designation)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Status*</label>
              <select class="form-select" id="usrStatusSel">
                ${USER_STATUSES.map(s => `<option value="${s}" ${usr.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Profile photo</label>
              <input type="file" class="form-control" id="usrPhoto" accept="image/*">
              <div class="form-text" id="usrPhotoTxt">${usr.photo ? global.UI.esc(usr.photo) : 'Optional image'}</div>
            </div>
          </div>

          <!-- Section 02: Transportation & access -->
          <div id="secTransport" class="mb-4">
            <div class="section-header-bar">02 &nbsp; Transportation &amp; access &mdash; roles ticked in Settings &rarr; Roles &amp; permissions</div>
            <div class="row g-3">
              <div class="col-md-2 trans-field">
                <label class="form-label fw-semibold">Transportation required*</label>
                <select class="form-select" id="usrTransReq">
                  <option value="Yes" ${usr.transport_required ? 'selected' : ''}>Yes</option>
                  <option value="No" ${!usr.transport_required ? 'selected' : ''}>No</option>
                </select>
              </div>
              <div class="col-md-3 trans-field trans-cond">
                <label class="form-label fw-semibold">Accommodation*</label>
                <select class="form-select" id="usrAccom">
                  <option value="">Select accommodation...</option>
                  ${accommodations.map(l => `<option value="${l.id}" ${usr.accommodation_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-3 trans-field trans-cond">
                <label class="form-label fw-semibold">Worksite*</label>
                <select class="form-select" id="usrWorksite">
                  <option value="">Select worksite...</option>
                  ${worksites.map(l => `<option value="${l.id}" ${usr.worksite_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-2 trans-field trans-cond">
                <label class="form-label fw-semibold">Shift*</label>
                <select class="form-select" id="usrShift">
                  ${SHIFTS.map(s => `<option value="${s}" ${usr.shift === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-2" id="canReqWrap">
                <label class="form-label fw-semibold">Can request vehicle</label>
                <div class="form-check mt-2">
                  <input class="form-check-input" type="checkbox" id="usrCanReq" ${usr.can_request_vehicle ? 'checked' : ''}>
                  <label class="form-check-label" for="usrCanReq">Enabled</label>
                </div>
              </div>
              <div class="col-12 d-none" id="drvTransHint">
                <div class="form-text"><i class="bi bi-info-circle me-1"></i>For a driver who also works in production: set Yes if they ride the staff bus on days they are not driving. They are left off any run they are driving that day.</div>
              </div>
            </div>
          </div>

          <!-- Section 03 & 04: Driver details -->
          <div id="secDriver" class="mb-4">
            <div class="section-header-bar">03 &nbsp; Driver details &mdash; shown only when Role = Driver</div>
            <div class="row g-3 mb-4">
              <div class="col-md-3">
                <label class="form-label fw-semibold">Nationality*</label>
                <input type="text" class="form-control" id="drvNat" value="${global.UI.esc(drv.nationality)}">
              </div>
              <div class="col-md-2">
                <label class="form-label fw-semibold">Date of birth</label>
                <input type="date" class="form-control" id="drvDob" value="${global.UI.esc(drv.dob)}">
              </div>
              <div class="col-md-2">
                <label class="form-label fw-semibold">Passport number*</label>
                <input type="text" class="form-control" id="drvPassport" value="${global.UI.esc(drv.passport_number)}">
              </div>
              <div class="col-md-2">
                <label class="form-label fw-semibold">Blood group</label>
                <input type="text" class="form-control" id="drvBlood" value="${global.UI.esc(drv.blood_group)}">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Driver type*</label>
                <select class="form-select" id="drvType">
                  ${driverTypes().map(t => `<option value="${t}" ${drv.driver_type === t ? 'selected' : ''}>${t}</option>`).join('')}
                </select>
              </div>

              <div class="col-md-3">
                <label class="form-label fw-semibold">Emergency contact name*</label>
                <input type="text" class="form-control" id="drvEmgName" value="${global.UI.esc(drv.emergency_contact_name)}">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Emergency phone</label>
                <input type="text" class="form-control" id="drvEmgPhone" value="${global.UI.esc(drv.emergency_phone)}">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Emergency contact email</label>
                <input type="email" class="form-control" id="drvEmgEmail" value="${global.UI.esc(drv.emergency_email)}">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Relationship</label>
                <select class="form-select" id="drvEmgRel">
                  ${RELATIONSHIPS.map(r => `<option value="${r}" ${drv.emergency_relationship === r ? 'selected' : ''}>${r}</option>`).join('')}
                </select>
              </div>

              <div class="col-md-3">
                <label class="form-label fw-semibold">Licence number*</label>
                <input type="text" class="form-control" id="drvLicNo" value="${global.UI.esc(drv.licence_number)}">
              </div>
              <div class="col-md-2">
                <label class="form-label fw-semibold">Licence issue</label>
                <input type="date" class="form-control" id="drvLicIssue" value="${global.UI.esc(drv.licence_issue_date)}">
              </div>
              <div class="col-md-2">
                <label class="form-label fw-semibold">Licence expiry date*</label>
                <input type="date" class="form-control" id="drvLicExp" value="${global.UI.esc(drv.licence_expiry_date)}">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Licence categories* (multi)</label>
                <div class="d-flex gap-3 pt-1">
                  ${allCats.map(c => `
                    <div class="form-check">
                      <input class="form-check-input drv-cat-chk" type="checkbox" value="${c.name}" id="cat_${c.name}" ${(drv.licence_categories || []).includes(c.name) ? 'checked' : ''}>
                      <label class="form-check-label" for="cat_${c.name}">${c.name}</label>
                    </div>
                  `).join('')}
                </div>
              </div>
              <div class="col-md-2">
                <label class="form-label fw-semibold">Licence copy</label>
                <input type="file" class="form-control form-control-sm" id="drvLicCopy">
                <div class="form-text small" id="drvLicCopyTxt">${drv.licence_copy ? global.UI.esc(drv.licence_copy) : 'Optional'}</div>
              </div>
              <div class="col-md-12">
                <label class="form-label fw-semibold">Licence notes</label>
                <input type="text" class="form-control" id="drvLicNotes" value="${global.UI.esc(drv.licence_notes)}">
              </div>
            </div>

            <div class="section-header-bar">04 &nbsp; Driver restriction &mdash; Driver only</div>
            <div class="row g-3">
              <div class="col-md-3">
                <label class="form-label fw-semibold">Restricted driver</label>
                <div class="form-check mt-2">
                  <input class="form-check-input" type="checkbox" id="drvRestricted" ${drv.is_restricted ? 'checked' : ''}>
                  <label class="form-check-label" for="drvRestricted">Restricted from assignments</label>
                </div>
              </div>
              <div class="col-md-9">
                <label class="form-label fw-semibold">Restriction reason* (if restricted)</label>
                <input type="text" class="form-control" id="drvRestrReason" value="${global.UI.esc(drv.restriction_reason)}" placeholder="Required when restricted">
              </div>
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 pt-3 border-top">
            <a href="${usr.role === 'Driver' && isEdit ? '#/drivers' : '#/users'}" class="btn btn-outline-secondary">Cancel</a>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>
    `;

    let selectedPhoto = usr.photo;
    let selectedLicCopy = drv.licence_copy;

    container.querySelector('#usrPhoto').addEventListener('change', e => {
      const f = e.target.files[0];
      if (f) { selectedPhoto = f.name; container.querySelector('#usrPhotoTxt').textContent = `${f.name} (selected)`; }
    });
    container.querySelector('#drvLicCopy').addEventListener('change', e => {
      const f = e.target.files[0];
      if (f) { selectedLicCopy = f.name; container.querySelector('#drvLicCopyTxt').textContent = `${f.name} (selected)`; }
    });

    let convert = null;
    function currentRole() {
      if (convert === 'app') return document.getElementById('usrConvertRole').value;
      if (convert === 'employee') return 'Employee';
      return document.getElementById('usrRoleSel').value;
    }
    function syncVisibility() {
      const role = currentRole();
      const transReq = document.getElementById('usrTransReq').value === 'Yes';

      document.getElementById('empIdLabel').textContent = role === 'Employee' ? 'Employee ID*' : 'Employee ID';
      document.getElementById('phoneLabel').textContent = role === 'Driver' ? 'Phone*' : 'Phone';
      const deptLabel = document.getElementById('deptLabel');
      if (deptLabel) deptLabel.textContent = (role === 'Employee' || role === 'Department Head') ? 'Department*' : 'Department';

      const showTrans = global.StorageService.roleCan(role, 'own_transport');
      const showReq = role !== 'Employee' && global.StorageService.roleCan(role, 'request_vehicle');
      document.getElementById('secTransport').classList.toggle('d-none', !showTrans && !showReq);
      document.querySelectorAll('.trans-field').forEach(el => el.classList.toggle('d-none', !showTrans));
      document.getElementById('canReqWrap').classList.toggle('d-none', !showReq);
      document.querySelectorAll('.trans-cond').forEach(el => el.classList.toggle('d-none', !showTrans || !transReq));
      document.getElementById('drvTransHint').classList.toggle('d-none', !(showTrans && role === 'Driver'));

      document.getElementById('secDriver').classList.toggle('d-none', role !== 'Driver');
    }

    // New users: staff transport starts at Yes for employees and No for the other roles.
    function defaultTransport() {
      if (isEdit) return;
      document.getElementById('usrTransReq').value = document.getElementById('usrRoleSel').value === 'Employee' ? 'Yes' : 'No';
    }
    document.getElementById('usrRoleSel').addEventListener('change', () => { defaultTransport(); syncVisibility(); });
    document.getElementById('usrConvertRole')?.addEventListener('change', syncVisibility);
    document.getElementById('usrTransReq').addEventListener('change', syncVisibility);
    document.getElementById('usrMakeApp')?.addEventListener('click', () => {
      convert = convert === 'app' ? null : 'app';
      document.getElementById('usrMakeAppBox').classList.toggle('d-none', convert !== 'app');
      syncVisibility();
    });
    document.getElementById('usrMakeEmp')?.addEventListener('click', () => {
      if (convert === 'employee') { convert = null; document.getElementById('usrMakeEmpNote').classList.add('d-none'); syncVisibility(); return; }
      global.UI.confirmDialog({
        title: 'Turn into an employee record',
        message: `${usr.first_name} will no longer sign in. The passenger record, department and transport details stay. This is not undone by changing a role.`,
        confirmLabel: 'Turn into an employee',
        confirmClass: 'btn-warning',
        onConfirm: () => {
          convert = 'employee';
          document.getElementById('usrMakeEmpNote').classList.remove('d-none');
          syncVisibility();
        }
      });
    });
    defaultTransport();
    syncVisibility();

    container.querySelector('#usrForm').addEventListener('submit', e => {
      e.preventDefault();
      const role = currentRole();
      const first_name = document.getElementById('usrFirst').value.trim();
      const last_name = document.getElementById('usrLast').value.trim();
      const employee_id = document.getElementById('usrEmpId').value.trim();
      const email = document.getElementById('usrEmail').value.trim();
      const phone = document.getElementById('usrPhone').value.trim();
      const department = document.getElementById('usrDept').value.trim();
      const designation = document.getElementById('usrDesig').value.trim();
      const status = document.getElementById('usrStatusSel').value;
      const errEl = document.getElementById('usrFormErr');
      const deptErr = document.getElementById('usrDeptErr');
      deptErr.classList.add('d-none');

      if ((role === 'Employee' || role === 'Department Head') && !department) {
        deptErr.textContent = 'Choose a department.';
        deptErr.classList.remove('d-none');
        errEl.textContent = 'Choose a department.';
        errEl.classList.remove('d-none');
        return;
      }
      if (!first_name || (role !== 'Employee' && !global.ValidationService.isEmail(email)) || (email && !global.ValidationService.isEmail(email))) {
        errEl.textContent = role === 'Employee' ? 'First name is required, and the email must be valid if you give one.' : 'First name and a valid Email are required.';
        errEl.classList.remove('d-none');
        return;
      }
      if (email && !global.ValidationService.isUnique('users', 'email', email, existing?.id || null)) {
        errEl.textContent = 'A user with this email already exists.';
        errEl.classList.remove('d-none');
        return;
      }
      if (role === 'Employee' && !employee_id) {
        errEl.textContent = 'Employee ID is required for Employee role.';
        errEl.classList.remove('d-none');
        return;
      }
      if (employee_id && !global.ValidationService.isUnique('users', 'employee_id', employee_id, existing?.id || null)) {
        errEl.textContent = 'Employee ID must be unique.';
        errEl.classList.remove('d-none');
        return;
      }
      if (role === 'Driver' && !phone) {
        errEl.textContent = 'Phone is required for Driver role.';
        errEl.classList.remove('d-none');
        return;
      }

      const transport_required = global.StorageService.roleCan(role, 'own_transport') && document.getElementById('usrTransReq').value === 'Yes';
      const accommodation_id = transport_required ? document.getElementById('usrAccom').value : null;
      const worksite_id = transport_required ? document.getElementById('usrWorksite').value : null;
      const shift = transport_required ? document.getElementById('usrShift').value : null;
      const can_request_vehicle = role !== 'Employee' && global.StorageService.roleCan(role, 'request_vehicle') ? document.getElementById('usrCanReq').checked : false;

      if (transport_required && (!accommodation_id || !worksite_id || !shift)) {
        errEl.textContent = 'Accommodation, Worksite, and Shift are required when Transportation required = Yes.';
        errEl.classList.remove('d-none');
        return;
      }

      // Driver validation
      let driverPayload = null;
      if (role === 'Driver') {
        const nationality = document.getElementById('drvNat').value.trim();
        const passport_number = document.getElementById('drvPassport').value.trim();
        const emergency_contact_name = document.getElementById('drvEmgName').value.trim();
        const licence_number = document.getElementById('drvLicNo').value.trim();
        const licence_expiry_date = document.getElementById('drvLicExp').value;
        const licence_categories = Array.from(document.querySelectorAll('.drv-cat-chk:checked')).map(c => c.value);
        const is_restricted = document.getElementById('drvRestricted').checked;
        const restriction_reason = document.getElementById('drvRestrReason').value.trim();

        if (!nationality || !passport_number || !emergency_contact_name || !licence_number || !licence_expiry_date || !licence_categories.length) {
          errEl.textContent = 'Driver Nationality, Passport number, Emergency contact name, Licence number, Licence expiry date, and at least one Licence category are required.';
          errEl.classList.remove('d-none');
          return;
        }
        if (is_restricted && !restriction_reason) {
          errEl.textContent = 'Restriction reason is required when Restricted driver is checked.';
          errEl.classList.remove('d-none');
          return;
        }
        driverPayload = {
          driver_type: document.getElementById('drvType').value,
          nationality,
          dob: document.getElementById('drvDob').value,
          passport_number,
          blood_group: document.getElementById('drvBlood').value.trim(),
          emergency_contact_name,
          emergency_phone: document.getElementById('drvEmgPhone').value.trim(),
          emergency_email: document.getElementById('drvEmgEmail').value.trim(),
          emergency_relationship: document.getElementById('drvEmgRel').value,
          licence_number,
          licence_issue_date: document.getElementById('drvLicIssue').value,
          licence_expiry_date,
          licence_categories,
          licence_copy: selectedLicCopy,
          licence_notes: document.getElementById('drvLicNotes').value.trim(),
          is_restricted,
          restriction_reason
        };
      }

      const userPayload = {
        role, first_name, last_name, employee_id, email: email || null, phone, department, designation, status,
        department_id: deptIdFor(department), app_access: role !== 'Employee',
        photo: selectedPhoto, transport_required, accommodation_id, worksite_id, shift, can_request_vehicle
      };

      if (isEdit) {
        if (convert === 'app') userPayload.must_change_password = true;
        if (convert === 'employee') userPayload.must_change_password = false;
        global.StorageService.update('users', existing.id, userPayload);
        if (role === 'Driver' && driverPayload) {
          if (existingDrv) {
            global.StorageService.update('driverProfiles', existingDrv.id, driverPayload);
            if (driverPayload.is_restricted && !existingDrv.is_restricted) {
              flagFutureDriverDutiesUnassigned(existingDrv.id, 'Driver restricted');
            }
          } else {
            const newDrv = global.StorageService.create('driverProfiles', { ...driverPayload, user_id: existing.id }, 'DRV');
            global.StorageService.create('vehicleDocuments', {
              owner_type: 'Driver', owner_id: newDrv.id, document_type: 'Driving Licence',
              document_number: driverPayload.licence_number, issue_date: driverPayload.licence_issue_date,
              expiry_date: driverPayload.licence_expiry_date, is_current: true,
              file_name: driverPayload.licence_copy || '', notes: driverPayload.licence_notes || ''
            }, 'DOC');
          }
        }
        global.ActivityLogService.log('Users', 'Update', `Updated user ${first_name} ${last_name} (${role})`, 'user', existing.id, []);
        global.UI.toast(`User ${first_name} ${last_name} updated.`);
      } else {
        const createdUser = global.StorageService.create('users', {
          ...userPayload, must_change_password: role !== 'Employee', locked_until: null, failed_login_attempts: 0
        }, 'USR');

        if (role === 'Driver' && driverPayload) {
          const newDrv = global.StorageService.create('driverProfiles', { ...driverPayload, user_id: createdUser.id }, 'DRV');
          global.StorageService.create('vehicleDocuments', {
            owner_type: 'Driver', owner_id: newDrv.id, document_type: 'Driving Licence',
            document_number: driverPayload.licence_number, issue_date: driverPayload.licence_issue_date,
            expiry_date: driverPayload.licence_expiry_date, is_current: true,
            file_name: driverPayload.licence_copy || '', notes: driverPayload.licence_notes || ''
          }, 'DOC');
        }

        global.ActivityLogService.log('Users', 'Create', `Created ${role} account for ${first_name} ${last_name}`, 'user', createdUser.id, []);
        global.NotificationService.notify('Account created', `${first_name} ${last_name} (${role}) created.`, 'user', createdUser.id);
        global.UI.toast(`User ${first_name} ${last_name} created. Temporary credentials logged (demo).`);
      }

      global.Router.navigate(role === 'Driver' && defaultRole === 'Driver' ? '/drivers' : (role === 'Employee' ? '/employees' : '/users'));
    });
  }

  global.Router.register('/users/add', renderUserForm);
  global.Router.register('/users/edit/:id', renderUserForm);
  global.Router.register('/employees/add', renderUserForm);
  global.Router.register('/employees/edit/:id', renderUserForm);

  function renderPersonDetail({ container, params }) {
    const u = global.StorageService.getById('users', params.id);
    if (!u) { global.UI.toast('Person not found.', 'danger'); global.Router.navigate(params.id ? '/users' : '/users'); return; }
    const grp = global.StorageService.getUserGroup(u.id);
    const back = u.role === 'Employee' ? '#/employees' : '#/users';
    const edit = u.role === 'Employee' ? `#/employees/edit/${u.id}` : `#/users/edit/${u.id}`;
    container.innerHTML = `
      ${global.UI.pageHeader({
        title: `${u.first_name} ${u.last_name}`.trim(),
        subtitle: shownDesignation(u),
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: u.role === 'Employee' ? 'Employees' : 'App users', hash: back }, { label: 'Details' }],
        actionsHtml: `<a href="${edit}" class="btn btn-primary btn-sm">Edit</a>${u.role === 'Employee' ? ' <button type="button" class="btn btn-outline-primary btn-sm" id="detailAbs">Not travelling</button>' : ''}`
      })}
      <div class="enterprise-card p-4"><dl class="row small mb-0">
        <dt class="col-sm-3">Employee ID</dt><dd class="col-sm-9">${global.UI.esc(u.employee_id || '—')}</dd>
        <dt class="col-sm-3">Role</dt><dd class="col-sm-9">${u.role === 'Employee' ? 'Employee (no login)' : global.UI.esc(u.role)}</dd>
        <dt class="col-sm-3">Department</dt><dd class="col-sm-9">${global.UI.esc(u.department || global.UI.departmentName(u.department_id))}</dd>
        <dt class="col-sm-3">Designation</dt><dd class="col-sm-9">${global.UI.esc(shownDesignation(u))}</dd>
        <dt class="col-sm-3">Email</dt><dd class="col-sm-9">${global.UI.esc(u.email || '—')}</dd>
        <dt class="col-sm-3">Phone</dt><dd class="col-sm-9">${global.UI.esc(u.phone || '—')}</dd>
        <dt class="col-sm-3">Status</dt><dd class="col-sm-9">${global.UI.statusBadge(u.status)}</dd>
        <dt class="col-sm-3">Transport required</dt><dd class="col-sm-9">${u.transport_required ? 'Yes' : 'No'}</dd>
        <dt class="col-sm-3">Accommodation</dt><dd class="col-sm-9">${global.UI.esc(global.StorageService.getLocationName(u.accommodation_id) || '—')}</dd>
        <dt class="col-sm-3">Site</dt><dd class="col-sm-9">${global.UI.esc(global.StorageService.getLocationName(u.worksite_id) || '—')}</dd>
        <dt class="col-sm-3">Shift</dt><dd class="col-sm-9">${global.UI.esc(u.shift || '—')}</dd>
        <dt class="col-sm-3">Group</dt><dd class="col-sm-9">${grp ? global.UI.esc(grp.name) : '—'}</dd>
        <dt class="col-sm-3">Not travelling</dt><dd class="col-sm-9">${global.UI.esc(absenceText(u.id))}</dd>
      </dl></div>`;
    container.querySelector('#detailAbs')?.addEventListener('click', () => openAbsenceDialog(u, () => renderPersonDetail({ container, params })));
  }
  global.Router.register('/users/detail/:id', renderPersonDetail);
  global.Router.register('/employees/detail/:id', renderPersonDetail);

  // SCREEN 12: Bulk Import Users
  function renderImport({ container }, preset) {
    let previewRows = [];
    let selectedRole = preset === 'employees' ? 'Employee' : 'Production Manager';
    let dupMode = 'Skip existing';

    function render() {
      const validCount = previewRows.filter(r => r.valid).length;
      const errCount = previewRows.length - validCount;

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: selectedRole === 'Employee' ? 'Bulk import employees' : 'Bulk import app users',
          subtitle: 'Download the template, fill it in Excel, upload it, check the rows and import the valid ones.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: preset === 'employees' ? 'Employees' : 'App users', hash: preset === 'employees' ? '#/employees' : '#/users' }, { label: 'Import' }]
        })}

        <div class="enterprise-card p-4 mb-3">
          <div class="row g-3 align-items-end">
            <div class="col-md-3">
              <label class="form-label fw-semibold">Role*</label>
              <select id="impRole" class="form-select">
                ${ROLES.map(r => `<option value="${r}" ${selectedRole === r ? 'selected' : ''}>${r}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Download template</label>
              <button type="button" id="impDownloadTpl" class="btn btn-outline-primary w-100">
                <i class="bi bi-download me-1"></i>${selectedRole.toLowerCase().replace(/\s+/g, '_')}_import_template.xlsx
              </button>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Excel / CSV file*</label>
              <input type="file" id="impFile" class="form-control" accept=".xlsx,.xls,.csv">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Duplicate handling*</label>
              <select id="impDup" class="form-select">
                <option value="Skip existing" ${dupMode === 'Skip existing' ? 'selected' : ''}>Skip existing</option>
                <option value="Reject duplicates" ${dupMode === 'Reject duplicates' ? 'selected' : ''}>Reject duplicates</option>
              </select>
            </div>
          </div>
          <div class="d-flex justify-content-end gap-2 mt-3">
            <button type="button" id="impLoadSampleBtn" class="btn btn-outline-secondary btn-sm">Load Sample Preview Data</button>
          </div>
        </div>

        ${previewRows.length ? `
          <div class="enterprise-card">
            <div class="d-flex flex-wrap justify-content-between align-items-center p-3 border-bottom">
              <div class="fw-semibold">
                Validation preview &mdash; ${previewRows.length} rows &bull;
                <span class="text-success">${validCount} valid</span> &bull;
                <span class="text-danger">${errCount} errors</span>
              </div>
              <div class="d-flex gap-2">
                ${errCount > 0 ? `<button type="button" id="impErrReportBtn" class="btn btn-outline-danger btn-sm">Download error report</button>` : ''}
                <button type="button" id="impCommitBtn" class="btn btn-primary btn-sm" ${validCount === 0 ? 'disabled' : ''}>Import valid rows (${validCount})</button>
              </div>
            </div>
            <div class="table-responsive">
              <table class="table table-enterprise">
                <thead>
                  <tr><th>Row</th><th>Employee ID</th><th>Name</th><th>Email</th><th>Result</th><th>Message</th></tr>
                </thead>
                <tbody>
                  ${previewRows.map(r => `
                    <tr>
                      <td>${r.row}</td>
                      <td><code>${global.UI.esc(r.employee_id || '—')}</code></td>
                      <td>${global.UI.esc(r.first_name + ' ' + r.last_name)}</td>
                      <td>${global.UI.esc(r.email)}</td>
                      <td>${global.UI.statusBadge(r.valid ? 'Valid' : 'Error')}</td>
                      <td class="small ${r.valid ? 'text-muted' : 'text-danger'}">${global.UI.esc(r.message || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : `<div class="enterprise-card p-4">${global.UI.emptyState('Select an Excel or CSV file (or click "Load Sample Preview Data") to validate rows.', 'bi-file-earmark-spreadsheet')}</div>`}
      `;

      container.querySelector('#impRole').addEventListener('change', e => { selectedRole = e.target.value; previewRows = []; render(); });
      container.querySelector('#impDup').addEventListener('change', e => { dupMode = e.target.value; });

      container.querySelector('#impDownloadTpl').addEventListener('click', () => {
        const sampleRow = selectedRole === 'Driver'
          ? [{ employee_id: 'EMP-201', first_name: 'Suresh', last_name: 'R.', email: 'suresh.driver@example.com', phone: '+971500009001', driver_type: 'Permanent', nationality: 'India', passport_number: 'P9001122', emergency_contact_name: 'Latha R.', licence_number: 'LIC-90001', licence_expiry_date: '2027-10-15', licence_categories: 'Light' }]
          : [{ employee_id: 'EMP-101', first_name: 'Vimal', last_name: selectedRole === 'Employee' ? '' : 'Raj', email: 'vimal@example.com', phone: '', department: 'Production', designation: 'Technician', transport_required: 'Yes', accommodation: 'Jebel Ali', worksite: 'ARES', shift: 'Day', can_request_vehicle: 'No' }];
        const cols = Object.keys(sampleRow[0]).map(k => ({ label: k, key: k }));
        global.ExportService.exportToExcel(`${selectedRole.toLowerCase().replace(/\s+/g, '_')}_import_template.xlsx`, 'Template', sampleRow, cols);
      });

      function validateRows(rawRows) {
        const existingUsers = global.StorageService.getAll('users');
        const locations = global.StorageService.getAll('locations');
        const seenEmails = new Set();
        const seenIds = new Set();

        previewRows = rawRows.map((row, idx) => {
          const empId = String(row.employee_id || row['Employee ID'] || '').trim();
          const first = String(row.first_name || row['First name'] || '').trim();
          const last = String(row.last_name || row['Last name'] || '').trim();
          const email = String(row.email || row['Email'] || '').trim();
          const phone = String(row.phone || row['Phone'] || '').trim();

          let valid = true;
          const msgs = [];
          if (!first) { valid = false; msgs.push('First name required'); }
          if ((selectedRole !== 'Employee' || email) && !global.ValidationService.isEmail(email)) { valid = false; msgs.push('Invalid email format'); }
          if (selectedRole === 'Employee' && !empId) { valid = false; msgs.push('Employee ID required'); }
          if (selectedRole === 'Driver' && !phone) { valid = false; msgs.push('Phone required for Driver'); }
          const deptName = String(row.department || row['Department'] || '').trim();
          const dep = deptName ? global.StorageService.peek('departments').find(d => !d.is_system && d.name.toLowerCase() === deptName.toLowerCase()) : null;
          if ((selectedRole === 'Employee' || selectedRole === 'Department Head') && !deptName) { valid = false; msgs.push(`Row ${idx + 2}: choose a department`); }
          else if (deptName && !dep) { valid = false; msgs.push(`Row ${idx + 2}: unknown department "${deptName}"`); }
          else if (dep && dep.status !== 'Active') { valid = false; msgs.push(`Row ${idx + 2}: department "${deptName}" is inactive`); }

          const dupUser = existingUsers.find(u => (email && String(u.email || '').toLowerCase() === email.toLowerCase()) || (empId && u.employee_id === empId));
          if (dupUser || (email && seenEmails.has(email.toLowerCase())) || (empId && seenIds.has(empId))) {
            valid = false;
            msgs.push(dupMode === 'Skip existing' ? 'Employee ID / Email already exists (skipped)' : 'Duplicate rejected');
          }
          if (email) seenEmails.add(email.toLowerCase());
          if (empId) seenIds.add(empId);

          const accomLoc = locations.find(l => l.type === 'Accommodation' && l.name.toLowerCase() === String(row.accommodation || '').trim().toLowerCase());
          const workLoc = locations.find(l => l.type === 'Work site' && l.name.toLowerCase() === String(row.worksite || '').trim().toLowerCase());

          return {
            row: idx + 2,
            employee_id: empId,
            first_name: first,
            last_name: last,
            email,
            phone,
            department: dep ? dep.name : '',
            department_id: dep ? dep.id : null,
            designation: String(row.designation || '').trim(),
            transport_required: String(row.transport_required || 'Yes').toLowerCase() === 'yes',
            accommodation_id: accomLoc ? accomLoc.id : (locations.find(l => l.type === 'Accommodation')?.id || null),
            worksite_id: workLoc ? workLoc.id : (locations.find(l => l.type === 'Work site')?.id || null),
            shift: row.shift || 'Day',
            can_request_vehicle: String(row.can_request_vehicle || 'No').toLowerCase() === 'yes',
            raw: row,
            valid,
            message: msgs.join('; ')
          };
        });
        render();
      }

      container.querySelector('#impFile').addEventListener('change', async e => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          const rows = await global.ExportService.parseSpreadsheetFile(f);
          validateRows(rows);
        } catch (err) {
          global.UI.toast(err.message || 'Could not parse file.', 'danger');
        }
      });

      container.querySelector('#impLoadSampleBtn').addEventListener('click', () => {
        // Examples follow the sample data: blank last name and phone for employees, blank phone for app users (a driver needs one).
        validateRows([
          { employee_id: 'EMP-101', first_name: 'Vimal', last_name: 'Raj', email: 'vimal@example.com', phone: '+971 50 000 0201', department: 'Production', accommodation: 'Jebel Ali', worksite: 'ARES', shift: 'Day' },
          { employee_id: 'EMP-102', first_name: 'Hari', last_name: 'Kumar', email: 'hari@example.com', phone: '+971 50 000 0202', department: 'Production', accommodation: 'LV-1', worksite: 'ARES', shift: 'Night' },
          { employee_id: 'EMP-108', first_name: 'Jose', last_name: 'M.', email: 'jose.example.com', phone: '+971 50 000 0208', department: 'Narnia' },
          { employee_id: 'EMP-001', first_name: 'Rajesh', last_name: 'Kumar', email: 'rajesh@example.com', phone: '+971 50 000 0101', department: 'Production' }
        ].map(r => ({ ...r, last_name: selectedRole === 'Employee' ? '' : r.last_name, phone: selectedRole === 'Driver' ? r.phone : '' })));
      });

      container.querySelector('#impErrReportBtn')?.addEventListener('click', () => {
        const errs = previewRows.filter(r => !r.valid);
        global.ExportService.exportToCsv('user_import_errors.csv', errs, [
          { label: 'Row', key: 'row' },
          { label: 'Employee ID', key: 'employee_id' },
          { label: 'Email', key: 'email' },
          { label: 'Error', key: 'message' }
        ]);
      });

      container.querySelector('#impCommitBtn')?.addEventListener('click', () => {
        const valids = previewRows.filter(r => r.valid);
        valids.forEach(v => {
          const created = global.StorageService.create('users', {
            employee_id: v.employee_id,
            first_name: v.first_name,
            last_name: v.last_name,
            email: v.email || null,
            phone: v.phone,
            role: selectedRole,
            department: v.department || '',
            department_id: v.department_id || null, app_access: selectedRole !== 'Employee',
            designation: v.designation || '',
            status: 'Active',
            transport_required: global.StorageService.roleCan(selectedRole, 'own_transport') ? v.transport_required : false,
            accommodation_id: v.accommodation_id,
            worksite_id: v.worksite_id,
            shift: v.shift,
            can_request_vehicle: selectedRole !== 'Employee' && global.StorageService.roleCan(selectedRole, 'request_vehicle') ? v.can_request_vehicle : false,
            must_change_password: selectedRole !== 'Employee',
            locked_until: null,
            failed_login_attempts: 0,
            photo: null
          }, 'USR');

          if (selectedRole === 'Driver') {
            const drv = global.StorageService.create('driverProfiles', {
              user_id: created.id,
              driver_type: v.raw.driver_type || 'Permanent', duty_start: '07:00', duty_end: '16:00', weekly_off_days: [7], assigned_vehicle_ids: [],
              nationality: v.raw.nationality || 'India',
              dob: '',
              passport_number: v.raw.passport_number || 'P000999',
              blood_group: '',
              emergency_contact_name: v.raw.emergency_contact_name || 'Emergency Contact',
              emergency_phone: '',
              emergency_email: '',
              emergency_relationship: 'Spouse',
              licence_number: v.raw.licence_number || `LIC-${created.id}`,
              licence_issue_date: '',
              licence_expiry_date: v.raw.licence_expiry_date || '2027-12-31',
              licence_categories: String(v.raw.licence_categories || 'Light').split(',').map(s => s.trim()),
              licence_copy: null,
              licence_notes: '',
              is_restricted: false,
              restriction_reason: ''
            }, 'DRV');
            global.StorageService.create('vehicleDocuments', {
              owner_type: 'Driver', owner_id: drv.id, document_type: 'Driving Licence',
              document_number: drv.licence_number, issue_date: '', expiry_date: drv.licence_expiry_date,
              is_current: true, file_name: '', notes: 'Imported'
            }, 'DOC');
          }
        });

        global.ActivityLogService.log('Users', 'Import', `Imported ${valids.length} ${selectedRole}(s) via bulk import`, 'user', null, []);
        global.UI.toast(`Successfully imported ${valids.length} ${selectedRole}(s).`);
        global.Router.navigate(selectedRole === 'Employee' ? '/employees' : '/users');
      });
    }

    render();
  }
  global.Router.register('/users/import', (ctx) => renderImport(ctx, 'app'));
  global.Router.register('/employees/import', (ctx) => renderImport(ctx, 'employees'));

  global.UserHelpers = { openDeactivateDialog, flagFutureDriverDutiesUnassigned };
})(window);
