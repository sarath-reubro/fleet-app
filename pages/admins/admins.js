(function (global) {
  'use strict';

  // SCREEN 08: Admin Users
  global.Router.register('/admins', ({ container }) => {
    let state = { query: '', status: 'All', page: 1 };

    function renderList() {
      const currentAdmin = global.AuthService.getCurrentAdmin();
      const all = global.StorageService.getAll('admins');
      const filtered = all.filter(a => {
        if (state.status !== 'All' && a.status !== state.status) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${a.first_name} ${a.last_name} ${a.email}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Admin users',
          subtitle: 'Single admin level. Self-deactivation and deactivation of the last active admin are blocked.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'User Management', hash: '#/users' }, { label: 'Admin users' }],
          actionsHtml: `<a href="#/admins/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add admin</a>`
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-5">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="admSearch" class="form-control form-control-sm" placeholder="Name or email" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Status</label>
              <select id="admStatus" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Active" ${state.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${state.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-md-3">
              <button type="button" id="admReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Lock</th>
                  <th>Last login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(a => {
                  const full = `${a.first_name} ${a.last_name}`.trim();
                  const lockText = a.locked_until ? `<span class="badge-soft-danger status-badge">Locked until ${global.UI.esc(a.locked_until.slice(11, 16))}</span>` : '—';
                  return `
                    <tr>
                      <td class="fw-semibold">${global.UI.esc(full)} ${currentAdmin && currentAdmin.id === a.id ? '<span class="badge bg-primary-subtle text-primary ms-1">You</span>' : ''}</td>
                      <td>${global.UI.esc(a.email)}</td>
                      <td>${global.UI.esc(a.phone || '—')}</td>
                      <td>${global.UI.statusBadge(a.status)}</td>
                      <td>${lockText}</td>
                      <td class="small text-muted">${global.ValidationService.formatDateTimeDisplay(a.last_login)}</td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <a href="#/admins/edit/${a.id}" class="btn btn-outline-primary">Edit</a>
                          ${a.locked_until ? `<button type="button" class="btn btn-outline-warning unlock-adm-btn" data-id="${a.id}">Unlock</button>` : ''}
                          <button type="button" class="btn btn-outline-secondary cred-adm-btn" data-id="${a.id}" title="${a.must_change_password ? 'Resend credentials' : 'Send reset instructions'}">
                            ${a.must_change_password ? 'Resend creds' : 'Reset pwd'}
                          </button>
                          <button type="button" class="btn btn-outline-${a.status === 'Active' ? 'danger' : 'success'} toggle-adm-btn" data-id="${a.id}">
                            ${a.status === 'Active' ? 'Deactivate' : 'Activate'}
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

      container.querySelector('#admSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#admStatus').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#admReset').addEventListener('click', () => { state = { query: '', status: 'All', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      // Unlock dialog (Screen 13)
      container.querySelectorAll('.unlock-adm-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const adm = global.StorageService.getById('admins', btn.getAttribute('data-id'));
          if (!adm) return;
          global.UI.confirmDialog({
            title: 'Unlock account',
            message: `Clear failed login attempts (${adm.failed_login_attempts}) and unlock ${adm.first_name} ${adm.last_name} (locked until ${adm.locked_until})?`,
            confirmLabel: 'Unlock now',
            confirmClass: 'btn-warning',
            onConfirm: () => {
              global.StorageService.update('admins', adm.id, { failed_login_attempts: 0, locked_until: null });
              global.ActivityLogService.log('Admin Users', 'Update', `Unlocked admin account ${adm.email}`, 'admin', adm.id, [{ field: 'Locked until', previous: adm.locked_until, updated: 'Cleared' }]);
              global.UI.toast(`Account ${adm.email} unlocked.`);
              renderList();
            }
          });
        });
      });

      // Resend credentials / reset password (Screen 13)
      container.querySelectorAll('.cred-adm-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const adm = global.StorageService.getById('admins', btn.getAttribute('data-id'));
          if (!adm) return;
          const isFirst = !!adm.must_change_password;
          global.UI.confirmDialog({
            title: isFirst ? 'Resend temporary credentials' : 'Send password reset instructions',
            message: isFirst
              ? `Re-send temporary credentials to ${adm.email} (Demo password: ${adm.password_demo})?`
              : `Send simulated password reset instructions to ${adm.email}?`,
            confirmLabel: 'Send',
            onConfirm: () => {
              global.ActivityLogService.log('Admin Users', 'Update', `${isFirst ? 'Resent credentials' : 'Sent password reset'} for ${adm.email}`, 'admin', adm.id, []);
              global.UI.toast(`Simulated ${isFirst ? 'credentials' : 'reset instructions'} logged for ${adm.email}.`);
            }
          });
        });
      });

      // Activate / Deactivate with guardrails
      container.querySelectorAll('.toggle-adm-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const adm = global.StorageService.getById('admins', btn.getAttribute('data-id'));
          if (!adm) return;
          if (currentAdmin && currentAdmin.id === adm.id && adm.status === 'Active') {
            global.UI.toast('You cannot deactivate your own active admin account.', 'danger');
            return;
          }
          const activeAdmins = global.StorageService.getAll('admins').filter(x => x.status === 'Active');
          if (adm.status === 'Active' && activeAdmins.length <= 1) {
            global.UI.toast('Cannot deactivate the last active administrator.', 'danger');
            return;
          }
          const next = adm.status === 'Active' ? 'Inactive' : 'Active';
          global.UI.confirmDialog({
            title: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} admin`,
            message: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} administrator ${adm.first_name} ${adm.last_name}? Deactivation revokes all active sessions.`,
            confirmLabel: next === 'Inactive' ? 'Deactivate' : 'Activate',
            confirmClass: next === 'Inactive' ? 'btn-danger' : 'btn-success',
            requireReason: next === 'Inactive',
            onConfirm: reason => {
              global.StorageService.update('admins', adm.id, { status: next });
              global.ActivityLogService.log('Admin Users', next === 'Active' ? 'Activate' : 'Deactivate', `${next} admin ${adm.email}`, 'admin', adm.id, [
                { field: 'Status', previous: adm.status, updated: next },
                ...(reason ? [{ field: 'Reason', previous: '—', updated: reason }] : [])
              ]);
              global.UI.toast(`Admin ${adm.email} set to ${next}.`);
              renderList();
            }
          });
        });
      });
    }

    renderList();
  });

  // SCREEN 09: Add / Edit Admin
  function renderAdminForm({ container, params }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('admins', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Admin not found.', 'danger');
      global.Router.navigate('/admins');
      return;
    }
    const adm = existing || { first_name: '', last_name: '', email: '', phone: '', status: 'Active', photo: null };

    container.innerHTML = `
      ${global.UI.pageHeader({
        title: isEdit ? 'Edit admin' : 'Add admin',
        subtitle: 'New admins receive a temporary password and must change it on first login.',
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Admin users', hash: '#/admins' }, { label: isEdit ? 'Edit admin' : 'Add admin' }]
      })}

      <div class="enterprise-card p-4">
        <div id="admFormErr" class="alert alert-danger py-2 small d-none"></div>
        <form id="admForm" novalidate>
          <div class="row g-3">
            <div class="col-md-4">
              <label class="form-label fw-semibold">First name*</label>
              <input type="text" class="form-control" id="admFirst" value="${global.UI.esc(adm.first_name)}" required>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Last name</label>
              <input type="text" class="form-control" id="admLast" value="${global.UI.esc(adm.last_name)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Email*</label>
              <input type="email" class="form-control" id="admEmail" value="${global.UI.esc(adm.email)}" required>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Phone</label>
              <input type="text" class="form-control" id="admPhone" value="${global.UI.esc(adm.phone)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Status*</label>
              <select class="form-select" id="admStatus">
                <option value="Active" ${adm.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${adm.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Profile photo</label>
              <input type="file" class="form-control" id="admPhoto" accept="image/*">
              <div class="form-text" id="admPhotoName">${adm.photo ? 'Current: ' + global.UI.esc(adm.photo) : 'Optional image file'}</div>
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <a href="#/admins" class="btn btn-outline-secondary">Cancel</a>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>
    `;

    let selectedPhoto = adm.photo;
    container.querySelector('#admPhoto').addEventListener('change', e => {
      const f = e.target.files[0];
      if (f) {
        selectedPhoto = f.name;
        container.querySelector('#admPhotoName').textContent = `Selected: ${f.name} (${Math.round(f.size / 1024)} KB — browser preview only)`;
      }
    });

    container.querySelector('#admForm').addEventListener('submit', e => {
      e.preventDefault();
      const first_name = document.getElementById('admFirst').value.trim();
      const last_name = document.getElementById('admLast').value.trim();
      const email = document.getElementById('admEmail').value.trim();
      const phone = document.getElementById('admPhone').value.trim();
      const status = document.getElementById('admStatus').value;
      const errEl = document.getElementById('admFormErr');

      if (!first_name || !global.ValidationService.isEmail(email)) {
        errEl.textContent = 'First name and a valid Email are required.';
        errEl.classList.remove('d-none');
        return;
      }
      if (!global.ValidationService.isUnique('admins', 'email', email, existing?.id || null)) {
        errEl.textContent = 'An admin with this email already exists.';
        errEl.classList.remove('d-none');
        return;
      }

      if (isEdit) {
        global.StorageService.update('admins', existing.id, { first_name, last_name, email, phone, status, photo: selectedPhoto });
        global.ActivityLogService.log('Admin Users', 'Update', `Updated admin ${first_name} ${last_name}`, 'admin', existing.id, []);
        global.UI.toast('Admin user updated.');
      } else {
        const tempPwd = 'Temp@1234';
        const created = global.StorageService.create('admins', {
          first_name, last_name, email, phone, status, photo: selectedPhoto,
          password_demo: tempPwd,
          must_change_password: true,
          failed_login_attempts: 0,
          locked_until: null,
          last_login: null
        }, 'ADM');
        global.ActivityLogService.log('Admin Users', 'Create', `Created admin ${first_name} ${last_name} (${email})`, 'admin', created.id, []);
        global.NotificationService.notify('Admin account created', `${first_name} ${last_name} added (${email}).`, 'admin', created.id);
        global.UI.toast(`Admin created. Demo temp password: ${tempPwd} (must change on first login).`);
      }
      global.Router.navigate('/admins');
    });
  }

  global.Router.register('/admins/add', renderAdminForm);
  global.Router.register('/admins/edit/:id', renderAdminForm);
})(window);
