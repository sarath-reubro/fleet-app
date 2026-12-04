(function (global) {
  'use strict';

  // SCREEN 56: My Profile
  global.Router.register('/settings/profile', ({ container }) => {
    const admin = global.AuthService.getCurrentAdmin();
    if (!admin) return;
    let photoName = admin.photo || '';

    container.innerHTML = `
      ${global.UI.pageHeader({
        title: 'My profile',
        subtitle: 'Manage your administrator profile details.',
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Settings' }, { label: 'My profile' }]
      })}

      <div class="enterprise-card p-4" style="max-width:760px;">
        <div id="profErr" class="alert alert-danger py-2 small d-none"></div>
        <form id="profForm" novalidate>
          <div class="row g-3">
            <div class="col-md-4">
              <label class="form-label fw-semibold">First name*</label>
              <input type="text" id="profFirst" class="form-control" value="${global.UI.esc(admin.first_name)}" required>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Last name</label>
              <input type="text" id="profLast" class="form-control" value="${global.UI.esc(admin.last_name)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Email (read-only)</label>
              <input type="email" class="form-control" value="${global.UI.esc(admin.email)}" readonly>
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold">Phone</label>
              <input type="text" id="profPhone" class="form-control" value="${global.UI.esc(admin.phone || '')}">
            </div>
            <div class="col-md-6">
              <label class="form-label fw-semibold">Photo</label>
              <input type="file" id="profPhoto" class="form-control" accept="image/*">
              <div class="form-text small" id="profPhotoTxt">${photoName ? global.UI.esc(photoName) : 'Optional image preview'}</div>
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <a href="#/dashboard" class="btn btn-outline-secondary">Cancel</a>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>
    `;

    container.querySelector('#profPhoto').addEventListener('change', e => {
      if (e.target.files[0]) {
        photoName = e.target.files[0].name;
        container.querySelector('#profPhotoTxt').textContent = photoName;
      }
    });

    container.querySelector('#profForm').addEventListener('submit', e => {
      e.preventDefault();
      const first_name = document.getElementById('profFirst').value.trim();
      const last_name = document.getElementById('profLast').value.trim();
      const phone = document.getElementById('profPhone').value.trim();
      if (!first_name) {
        const err = document.getElementById('profErr');
        err.textContent = 'First name is required.';
        err.classList.remove('d-none');
        return;
      }
      global.AuthService.updateProfile({ first_name, last_name, phone, photo: photoName });
      global.HeaderComponent.render();
      global.UI.toast('Profile saved.');
    });
  });

  // SCREEN 57: Change Password
  global.Router.register('/settings/password', ({ container }) => {
    container.innerHTML = `
      ${global.UI.pageHeader({
        title: 'Change password',
        subtitle: 'Minimum 8 characters with uppercase, lowercase, number, and symbol.',
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Settings' }, { label: 'Change password' }]
      })}

      <div class="enterprise-card p-4" style="max-width:560px;">
        <div id="chgPwdErr" class="alert alert-danger py-2 small d-none"></div>
        <form id="chgPwdForm" novalidate>
          <div class="mb-3">
            <label class="form-label fw-semibold">Current password*</label>
            <div class="input-group">
              <input type="password" id="curPwd" class="form-control" required>
              <button type="button" class="btn btn-outline-secondary chg-toggle" data-t="curPwd"><i class="bi bi-eye"></i></button>
            </div>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">New password*</label>
            <div class="input-group">
              <input type="password" id="newPwd" class="form-control" required>
              <button type="button" class="btn btn-outline-secondary chg-toggle" data-t="newPwd"><i class="bi bi-eye"></i></button>
            </div>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Confirm password*</label>
            <div class="input-group">
              <input type="password" id="confPwd" class="form-control" required>
              <button type="button" class="btn btn-outline-secondary chg-toggle" data-t="confPwd"><i class="bi bi-eye"></i></button>
            </div>
          </div>
          <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <a href="#/dashboard" class="btn btn-outline-secondary">Cancel</a>
            <button type="submit" class="btn btn-primary">Change password</button>
          </div>
        </form>
      </div>
    `;

    container.querySelectorAll('.chg-toggle').forEach(b => {
      b.addEventListener('click', () => {
        const inp = document.getElementById(b.getAttribute('data-t'));
        inp.type = inp.type === 'password' ? 'text' : 'password';
      });
    });

    container.querySelector('#chgPwdForm').addEventListener('submit', e => {
      e.preventDefault();
      const cur = document.getElementById('curPwd').value;
      const np = document.getElementById('newPwd').value;
      const cp = document.getElementById('confPwd').value;
      const err = document.getElementById('chgPwdErr');

      if (!cur || !np || !cp) {
        err.textContent = 'All password fields are required.';
        err.classList.remove('d-none');
        return;
      }
      if (!global.ValidationService.isStrongPassword(np)) {
        err.textContent = 'New password must be at least 8 characters and include uppercase, lowercase, number, and symbol.';
        err.classList.remove('d-none');
        return;
      }
      if (np !== cp) {
        err.textContent = 'New password and confirmation do not match.';
        err.classList.remove('d-none');
        return;
      }

      const res = global.AuthService.changePassword(cur, np);
      if (!res.ok) {
        err.textContent = res.error;
        err.classList.remove('d-none');
        return;
      }
      global.ActivityLogService.log('Settings', 'Update', 'Changed own account password', 'admin', null, []);
      global.UI.toast('Password changed successfully.');
      global.Router.navigate('/dashboard');
    });
  });
})(window);
