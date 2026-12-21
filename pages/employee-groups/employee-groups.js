(function (global) {
  'use strict';

  const SHIFTS = ['Day', 'Night', 'General'];

  function getGroupMemberCount(groupId) {
    const members = global.StorageService.getAll('employeeGroupMembers').filter(m => m.group_id === groupId && global.DailyTransportEngine.membershipActive(m, global.StorageService.getRefDate()));
    const users = global.StorageService.getAll('users');
    return members.filter(m => {
      const u = users.find(usr => usr.id === m.user_id);
      return u && u.status === 'Active';
    }).length;
  }

  // SCREEN 10: Employee Groups List
  global.Router.register('/employee-groups', ({ container }) => {
    let state = { query: '', accom: 'All', work: 'All', shift: 'All', status: 'All', page: 1 };

    function renderList() {
      const groups = global.StorageService.withNewestFirst(global.StorageService.getAll('employeeGroups'));
      const accoms = global.StorageService.getAll('locations').filter(l => l.type === 'Accommodation');
      const works = global.StorageService.getAll('locations').filter(l => l.type === 'Work site');

      const filtered = groups.filter(g => {
        if (state.accom !== 'All' && g.accommodation_id !== state.accom) return false;
        if (state.work !== 'All' && g.worksite_id !== state.work) return false;
        if (state.shift !== 'All' && g.shift !== state.shift) return false;
        if (state.status !== 'All' && g.status !== state.status) return false;
        if (state.query && !g.name.toLowerCase().includes(state.query.toLowerCase())) return false;
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);
      const employeeCount = global.StorageService.getAll('users').filter(u => u.role === 'Employee').length;

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Employee groups',
          subtitle: 'Employees who live in the same place, work at the same site and work the same shift. Timetables carry whole groups. Open a group to move people to another group from a date.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Employees', hash: '#/employees' }, { label: 'Employee groups' }],
          actionsHtml: `
            <button type="button" id="exportGrpBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/employee-groups/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add group</a>
          `
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="grpSearch" class="form-control form-control-sm" placeholder="Group name" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Accommodation</label>
              <select id="grpAccom" class="form-select form-select-sm">
                <option value="All">All</option>
                ${accoms.map(l => `<option value="${l.id}" ${state.accom === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Worksite</label>
              <select id="grpWork" class="form-select form-select-sm">
                <option value="All">All</option>
                ${works.map(l => `<option value="${l.id}" ${state.work === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Shift</label>
              <select id="grpShift" class="form-select form-select-sm">
                <option value="All">All</option>
                ${SHIFTS.map(s => `<option value="${s}" ${state.shift === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Status</label>
              <select id="grpStatus" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Active" ${state.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${state.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-md-1">
              <button type="button" id="grpReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        ${employeeCount ? '' : `<div class="alert alert-light border" id="grpEmptyEmployees">No employees added. Staff runs work without names.</div>`}

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Group</th>
                  <th>Accommodation</th>
                  <th>Worksite</th>
                  <th>Shift</th>
                  <th>Members</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(g => `
                  <tr>
                    <td class="fw-semibold">${global.UI.esc(g.name)}</td>
                    <td>${global.UI.esc(global.StorageService.getLocationName(g.accommodation_id))}</td>
                    <td>${global.UI.esc(global.StorageService.getLocationName(g.worksite_id))}</td>
                    <td>${global.UI.esc(g.shift)}</td>
                    <td><span class="badge bg-light text-dark border">${getGroupMemberCount(g.id)}</span></td>
                    <td>${global.UI.statusBadge(g.status)}</td>
                    <td>
                      <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary view-grp-btn" data-id="${g.id}">View</button>
                        <a href="#/employee-groups/edit/${g.id}" class="btn btn-outline-primary">Edit</a>
                        <button type="button" class="btn btn-outline-${g.status === 'Active' ? 'danger' : 'success'} toggle-grp-btn" data-id="${g.id}">
                          ${g.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="7">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#grpSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#grpAccom').addEventListener('change', e => { state.accom = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#grpWork').addEventListener('change', e => { state.work = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#grpShift').addEventListener('change', e => { state.shift = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#grpStatus').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#grpReset').addEventListener('click', () => { state = { query: '', accom: 'All', work: 'All', shift: 'All', status: 'All', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelector('#exportGrpBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_employee_groups.xlsx', 'Groups', filtered, [
          { label: 'Group', key: 'name' },
          { label: 'Accommodation', value: r => global.StorageService.getLocationName(r.accommodation_id) },
          { label: 'Worksite', value: r => global.StorageService.getLocationName(r.worksite_id) },
          { label: 'Shift', key: 'shift' },
          { label: 'Members', value: r => getGroupMemberCount(r.id) },
          { label: 'Status', key: 'status' }
        ]);
      });

      container.querySelectorAll('.view-grp-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const g = global.StorageService.getById('employeeGroups', btn.getAttribute('data-id'));
          if (!g) return;
          const mems = global.StorageService.getAll('employeeGroupMembers').filter(m => m.group_id === g.id).filter(m => global.DailyTransportEngine.membershipActive(m, global.StorageService.getRefDate()));
          const users = global.StorageService.getAll('users');
          const rows = mems.map(m => users.find(u => u.id === m.user_id)).filter(Boolean);
          const others = global.StorageService.getAll('employeeGroups').filter(x => x.id !== g.id && x.status === 'Active');

          const vm = global.UI.showModal({
            title: g.name,
            size: 'modal-lg',
            bodyHtml: `
              <div class="small mb-3">
                <strong>Accommodation:</strong> ${global.UI.esc(global.StorageService.getLocationName(g.accommodation_id))} &bull;
                <strong>Worksite:</strong> ${global.UI.esc(global.StorageService.getLocationName(g.worksite_id))} &bull;
                <strong>Shift:</strong> ${global.UI.esc(g.shift)} &bull;
                ${global.UI.statusBadge(g.status)}
              </div>
              <div class="table-responsive">
                <table class="table table-sm table-bordered small mb-0">
                  <thead class="table-light"><tr><th style="width:30px"><input type="checkbox" class="form-check-input" id="mvAll" aria-label="Select all"></th><th>Employee ID</th><th>Name</th><th>Designation</th><th>Status</th></tr></thead>
                  <tbody>
                    ${rows.length ? rows.map(u => `<tr><td><input type="checkbox" class="form-check-input mv-chk" value="${u.id}" aria-label="Select"></td><td>${global.UI.esc(u.employee_id)}</td><td>${global.UI.esc(u.first_name + ' ' + u.last_name)}</td><td>${global.UI.esc(u.designation || '')}</td><td>${global.UI.statusBadge(u.status)}</td></tr>`).join('') : '<tr><td colspan="5" class="text-center text-muted">No members</td></tr>'}
                  </tbody>
                </table>
              </div>
              ${rows.length ? `<div class="mt-3 p-2 border rounded bg-light-subtle">
                <div class="fw-semibold small mb-1">Move the selected employees (shift change, new accommodation)</div>
                <div class="row g-2 align-items-end">
                  <div class="col-md-6"><label class="form-label small" for="mvTo">To group</label><select id="mvTo" class="form-select form-select-sm">${others.map(o => `<option value="${o.id}">${global.UI.esc(o.name)}</option>`).join('')}</select></div>
                  <div class="col-md-3"><label class="form-label small" for="mvFrom">From date</label><input type="date" id="mvFrom" class="form-control form-control-sm" value="${global.StorageService.getRefDate()}"></div>
                  <div class="col-md-3"><button type="button" id="mvBtn" class="btn btn-sm btn-primary w-100">Move</button></div>
                </div>
                <div class="small text-muted mt-1">Runs from that date carry them in their new group. Runs before that date are not changed.</div>
              </div>` : ''}
            `,
            footerHtml: `<a href="#/employee-groups/edit/${g.id}" class="btn btn-primary btn-sm" data-bs-dismiss="modal">Edit</a> <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>`
          });
          vm.modalEl.querySelector('#mvAll')?.addEventListener('change', e => vm.modalEl.querySelectorAll('.mv-chk').forEach(c => { c.checked = e.target.checked; }));
          vm.modalEl.querySelector('#mvBtn')?.addEventListener('click', () => {
            const ids = [...vm.modalEl.querySelectorAll('.mv-chk:checked')].map(c => c.value);
            const to = global.StorageService.getById('employeeGroups', vm.modalEl.querySelector('#mvTo').value);
            const eff = vm.modalEl.querySelector('#mvFrom').value;
            if (!ids.length || !to || !eff) { global.UI.toast('Select employees, a group and a date.', 'danger'); return; }
            const dayBefore = global.ValidationService.addDaysToDate(eff, -1);
            global.StorageService.batch(() => {
              ids.forEach(uid => {
                global.StorageService.peek('employeeGroupMembers').filter(m => m.user_id === uid && (!m.to_date || m.to_date >= eff)).map(m => ({ ...m })).forEach(m => {
                  if (m.from_date && m.from_date >= eff) global.StorageService.remove('employeeGroupMembers', m.id);
                  else global.StorageService.update('employeeGroupMembers', m.id, { to_date: dayBefore });
                });
                global.StorageService.create('employeeGroupMembers', { group_id: to.id, user_id: uid, from_date: eff, to_date: null }, 'EGM');
                global.StorageService.update('users', uid, { accommodation_id: to.accommodation_id, worksite_id: to.worksite_id, shift: to.shift });
              });
            });
            global.DailyTransportEngine.syncFutureRuns();
            global.ActivityLogService.log('Employee Groups', 'Move', `Moved ${ids.length} employee(s) from ${g.name} to ${to.name} from ${eff}`, 'employeeGroup', to.id, []);
            vm.modal.hide();
            global.UI.toast(`${ids.length} employee(s) move to ${to.name} from ${global.ValidationService.formatDayShort(eff)}.`);
            renderList();
          });
        });
      });

      container.querySelectorAll('.toggle-grp-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const g = global.StorageService.getById('employeeGroups', btn.getAttribute('data-id'));
          if (!g) return;
          const next = g.status === 'Active' ? 'Inactive' : 'Active';
          global.UI.confirmDialog({
            title: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} employee group`,
            message: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} "${g.name}"? Groups referenced by active timetables cannot be deleted, only deactivated.`,
            confirmLabel: next === 'Inactive' ? 'Deactivate' : 'Activate',
            confirmClass: next === 'Inactive' ? 'btn-danger' : 'btn-success',
            onConfirm: () => {
              global.StorageService.update('employeeGroups', g.id, { status: next });
              global.ActivityLogService.log('Employee Groups', next === 'Active' ? 'Activate' : 'Deactivate', `${next} group ${g.name}`, 'employeeGroup', g.id, [{ field: 'Status', previous: g.status, updated: next }]);
              global.UI.toast(`Group ${g.name} set to ${next}.`);
              renderList();
            }
          });
        });
      });
    }

    renderList();
  });

  // SCREEN 11: Add / Edit Employee Group
  function renderGroupForm({ container, params }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('employeeGroups', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Employee group not found.', 'danger');
      global.Router.navigate('/employee-groups');
      return;
    }

    const accoms = global.StorageService.getAll('locations').filter(l => l.status === 'Active' && l.type === 'Accommodation');
    const works = global.StorageService.getAll('locations').filter(l => l.status === 'Active' && l.type === 'Work site');
    const grp = existing || { name: '', accommodation_id: accoms[0]?.id || '', worksite_id: works[0]?.id || '', shift: 'Day', description: '', status: 'Active' };

    const initialMemberIds = isEdit
      ? global.StorageService.getAll('employeeGroupMembers').filter(m => m.group_id === existing.id).filter(m => global.DailyTransportEngine.membershipActive(m, global.StorageService.getRefDate())).map(m => m.user_id)
      : [];

    let selectedMemberIds = [...initialMemberIds];
    let unmatchedNotices = [];

    function getEligibleEmployees(accomId, workId, shift) {
      const allUsers = global.StorageService.getAll('users');
      const allMembers = global.StorageService.getAll('employeeGroupMembers');
      const activeGroups = new Set(global.StorageService.getAll('employeeGroups').filter(g => g.status === 'Active' && g.id !== (existing?.id || null)).map(g => g.id));

      return allUsers.filter(u => {
        if (u.status !== 'Active' || !u.transport_required) return false;
        if (!global.StorageService.roleCan(u.role, 'own_transport')) return false;
        if (u.accommodation_id !== accomId || u.worksite_id !== workId || u.shift !== shift) return false;
        // Enforce one active group membership
        const otherActive = allMembers.some(m => m.user_id === u.id && activeGroups.has(m.group_id) && global.DailyTransportEngine.membershipActive(m, global.StorageService.getRefDate()));
        if (otherActive) return false;
        return true;
      });
    }

    function renderForm() {
      const allUsers = global.StorageService.getAll('users');
      const eligible = getEligibleEmployees(grp.accommodation_id, grp.worksite_id, grp.shift).filter(u => !selectedMemberIds.includes(u.id));
      const memberObjs = selectedMemberIds.map(id => allUsers.find(u => u.id === id)).filter(Boolean);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: isEdit ? 'Edit employee group' : 'Add employee group',
          subtitle: 'Members must live at the accommodation, work at the site and work the shift of this group, and not be in another group.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Employees', hash: '#/employees' }, { label: 'Employee groups', hash: '#/employee-groups' }, { label: isEdit ? 'Edit group' : 'Add group' }]
        })}

        <div class="enterprise-card p-4 mb-3">
          <div id="grpErr" class="alert alert-danger py-2 small d-none"></div>
          <div class="row g-3">
            <div class="col-md-3">
              <label class="form-label fw-semibold">Group name*</label>
              <input type="text" id="grpName" class="form-control" value="${global.UI.esc(grp.name)}" placeholder="e.g. Jebel Ali – ARES – Day">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Accommodation*</label>
              <select id="grpAccom" class="form-select">
                ${accoms.map(l => `<option value="${l.id}" ${grp.accommodation_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Work site*</label>
              <select id="grpWork" class="form-select">
                ${works.map(l => `<option value="${l.id}" ${grp.worksite_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Shift*</label>
              <select id="grpShift" class="form-select">
                ${SHIFTS.map(s => `<option value="${s}" ${grp.shift === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-9">
              <label class="form-label fw-semibold">Description</label>
              <input type="text" id="grpDesc" class="form-control" value="${global.UI.esc(grp.description)}">
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Status*</label>
              <select id="grpStatus" class="form-select">
                <option value="Active" ${grp.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${grp.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
          </div>
        </div>

        <div class="enterprise-card p-4">
          <div class="section-header-bar">Members</div>
          <div class="row g-3 mb-3 align-items-end">
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Add by filter</label>
              <button type="button" id="addByFilterBtn" class="btn btn-outline-primary btn-sm w-100">
                <i class="bi bi-funnel me-1"></i>Auto-add matching eligible (${eligible.length})
              </button>
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Select employee</label>
              <div class="input-group input-group-sm">
                <select id="selectEmpDropdown" class="form-select">
                  <option value="">Choose eligible employee...</option>
                  ${eligible.map(u => `<option value="${u.id}">${global.UI.esc(u.employee_id)} &middot; ${global.UI.esc(u.first_name + ' ' + u.last_name)}</option>`).join('')}
                </select>
                <button type="button" id="addSingleEmpBtn" class="btn btn-outline-primary">Add</button>
              </div>
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Upload employee IDs (Excel/CSV)</label>
              <div class="d-flex gap-2">
                <input type="file" id="uploadEmpIdsFile" class="form-control form-control-sm" accept=".xlsx,.xls,.csv">
                <button type="button" id="dlEmpIdTplBtn" class="btn btn-outline-secondary btn-sm text-nowrap">Template</button>
              </div>
            </div>
          </div>

          ${unmatchedNotices.length ? `<div class="alert alert-warning small py-2">${unmatchedNotices.map(n => global.UI.esc(n)).join(' | ')}</div>` : ''}

          <div class="fw-semibold small mb-2">Selected members (preview: ${memberObjs.length})</div>
          <div class="table-responsive border rounded mb-3">
            <table class="table table-enterprise table-sm mb-0">
              <thead><tr><th>Employee ID</th><th>Name</th><th>Accommodation</th><th>Worksite</th><th>Shift</th><th>Action</th></tr></thead>
              <tbody>
                ${memberObjs.length ? memberObjs.map(u => `
                  <tr>
                    <td><code>${global.UI.esc(u.employee_id)}</code></td>
                    <td>${global.UI.esc(u.first_name + ' ' + u.last_name)}</td>
                    <td>${global.UI.esc(global.StorageService.getLocationName(u.accommodation_id))}</td>
                    <td>${global.UI.esc(global.StorageService.getLocationName(u.worksite_id))}</td>
                    <td>${global.UI.esc(u.shift)}</td>
                    <td><button type="button" class="btn btn-sm btn-outline-danger remove-mem-btn" data-uid="${u.id}">Remove</button></td>
                  </tr>
                `).join('') : `<tr><td colspan="6" class="text-center text-muted py-3">No members added yet.</td></tr>`}
              </tbody>
            </table>
          </div>

          <div class="d-flex justify-content-end gap-2">
            <a href="#/employee-groups" class="btn btn-outline-secondary">Cancel</a>
            <button type="button" id="saveGrpBtn" class="btn btn-primary">Save</button>
          </div>
        </div>
      `;

      const syncHeaderInputs = () => {
        grp.name = container.querySelector('#grpName').value;
        grp.accommodation_id = container.querySelector('#grpAccom').value;
        grp.worksite_id = container.querySelector('#grpWork').value;
        grp.shift = container.querySelector('#grpShift').value;
        grp.description = container.querySelector('#grpDesc').value;
        grp.status = container.querySelector('#grpStatus').value;
      };

      ['#grpAccom', '#grpWork', '#grpShift'].forEach(sel => {
        container.querySelector(sel).addEventListener('change', () => { syncHeaderInputs(); renderForm(); });
      });

      container.querySelector('#addByFilterBtn').addEventListener('click', () => {
        syncHeaderInputs();
        eligible.forEach(u => { if (!selectedMemberIds.includes(u.id)) selectedMemberIds.push(u.id); });
        renderForm();
      });

      container.querySelector('#addSingleEmpBtn').addEventListener('click', () => {
        syncHeaderInputs();
        const uid = container.querySelector('#selectEmpDropdown').value;
        if (uid && !selectedMemberIds.includes(uid)) selectedMemberIds.push(uid);
        renderForm();
      });

      container.querySelector('#dlEmpIdTplBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('group_employee_ids_template.xlsx', 'EmployeeIDs', [{ employee_id: 'EMP-023' }], [{ label: 'employee_id', key: 'employee_id' }]);
      });

      container.querySelector('#uploadEmpIdsFile').addEventListener('change', async e => {
        syncHeaderInputs();
        const f = e.target.files[0];
        if (!f) return;
        try {
          const rows = await global.ExportService.parseSpreadsheetFile(f);
          unmatchedNotices = [];
          const eligMap = new Map(getEligibleEmployees(grp.accommodation_id, grp.worksite_id, grp.shift).map(u => [u.employee_id.toUpperCase(), u]));
          for (const r of rows) {
            const eid = String(r.employee_id || r['Employee ID'] || Object.values(r)[0] || '').trim().toUpperCase();
            if (!eid) continue;
            const match = eligMap.get(eid);
            if (match) {
              if (!selectedMemberIds.includes(match.id)) selectedMemberIds.push(match.id);
            } else {
              unmatchedNotices.push(`Unmatched / ineligible ID: ${eid}`);
            }
          }
          renderForm();
        } catch (err) {
          global.UI.toast(err.message, 'danger');
        }
      });

      container.querySelectorAll('.remove-mem-btn').forEach(b => {
        b.addEventListener('click', () => {
          syncHeaderInputs();
          const uid = b.getAttribute('data-uid');
          selectedMemberIds = selectedMemberIds.filter(id => id !== uid);
          renderForm();
        });
      });

      container.querySelector('#saveGrpBtn').addEventListener('click', () => {
        syncHeaderInputs();
        const errEl = container.querySelector('#grpErr');
        if (!grp.name.trim() || !grp.accommodation_id || !grp.worksite_id || !grp.shift) {
          errEl.textContent = 'Group name, Accommodation, Worksite, and Shift are required.';
          errEl.classList.remove('d-none');
          return;
        }

        let targetId;
        if (isEdit) {
          global.StorageService.update('employeeGroups', existing.id, grp);
          targetId = existing.id;
        } else {
          const created = global.StorageService.create('employeeGroups', grp, 'GRP');
          targetId = created.id;
        }
        // Keep membership history: removed members end yesterday, new members start today.
        const today = global.StorageService.getRefDate();
        const yesterday = global.ValidationService.addDaysToDate(today, -1);
        global.StorageService.batch(() => {
          initialMemberIds.filter(uid => !selectedMemberIds.includes(uid)).forEach(uid => {
            global.StorageService.peek('employeeGroupMembers').filter(m => m.group_id === targetId && m.user_id === uid && global.DailyTransportEngine.membershipActive(m, today)).map(m => ({ ...m }))
              .forEach(m => { if (m.from_date && m.from_date >= today) global.StorageService.remove('employeeGroupMembers', m.id); else global.StorageService.update('employeeGroupMembers', m.id, { to_date: yesterday }); });
          });
          selectedMemberIds.filter(uid => !initialMemberIds.includes(uid)).forEach(uid => {
            global.StorageService.create('employeeGroupMembers', { group_id: targetId, user_id: uid, from_date: today, to_date: null }, 'EGM');
          });
        });
        global.DailyTransportEngine.syncFutureRuns();

        global.ActivityLogService.log('Employee Groups', isEdit ? 'Update' : 'Create', `${isEdit ? 'Updated' : 'Created'} group ${grp.name} (${selectedMemberIds.length} members)`, 'employeeGroup', targetId, []);
        global.UI.toast(`Employee group "${grp.name}" saved.`);
        global.Router.navigate('/employee-groups');
      });
    }

    renderForm();
  }

  global.Router.register('/employee-groups/add', renderGroupForm);
  global.Router.register('/employee-groups/edit/:id', renderGroupForm);
})(window);
