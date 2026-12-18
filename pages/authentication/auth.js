(function (global) {
  'use strict';

  function authHeaderHtml(subtitle) {
    return `
      <div class="text-center mb-4">
        ${(global.StorageService.peekSettings().company || {}).logo ? `<img src="${global.UI.esc(global.StorageService.peekSettings().company.logo)}" alt="" style="height:48px" class="mb-2">` : `<div class="d-inline-flex align-items-center justify-content-center bg-primary text-white rounded-3 mb-2" style="width:48px;height:48px;font-size:1.5rem;">
          <i class="bi bi-truck"></i>
        </div>`}
        <h4 class="fw-bold mb-1">${global.UI.esc((global.StorageService.peekSettings().company || {}).name || 'MSPV')} Transport</h4>
        <div class="text-muted small">${global.UI.esc(subtitle)}</div>
        <span class="proto-pill mt-2 d-inline-block">PROTOTYPE / DEMO</span> <span class="badge bg-primary mt-2 align-top" data-proto-version title="Prototype v1.1 (seed 3.2.0), after the 15 Dec client review">v1.1</span>
      </div>
    `;
  }

  // SCREEN 01: Login
  global.Router.register('/login', ({ renderAuthShell }) => {
    renderAuthShell(`
      ${authHeaderHtml('Fleet & Driver Management · Admin panel')}
      <div class="alert alert-info py-2 px-3 small mb-3">
        <div class="fw-semibold mb-1"><i class="bi bi-info-circle me-1"></i>Demo login for this prototype</div>
        <div>Email: <code>admin@fdms-demo.example</code></div>
        <div>Password: <code>Demo@123</code></div>
        <button type="button" class="btn btn-sm btn-outline-primary mt-2" id="fillDemoCredsBtn">Fill in demo login</button>
      </div>
      <div id="loginError" class="alert alert-danger py-2 small d-none"></div>
      <form id="loginForm" novalidate>
        <div class="mb-3">
          <label class="form-label fw-semibold">Email*</label>
          <input type="email" class="form-control" id="loginEmail" placeholder="admin@fdms-demo.example" required>
        </div>
        <div class="mb-3">
          <label class="form-label fw-semibold">Password*</label>
          <div class="input-group">
            <input type="password" class="form-control" id="loginPassword" placeholder="Enter password" required>
            <button type="button" class="btn btn-outline-secondary" id="toggleLoginPwd" title="Show/hide password">
              <i class="bi bi-eye"></i>
            </button>
          </div>
        </div>
        <div class="d-flex justify-content-between align-items-center mb-3">
          <div class="form-check">
            <input class="form-check-input" type="checkbox" id="loginRemember">
            <label class="form-check-label small" for="loginRemember">Keep me signed in on this device</label>
          </div>
          <a href="#/forgot-password" class="small text-decoration-none">Forgot password?</a>
        </div>
        <button type="submit" class="btn btn-primary w-100 fw-semibold">Sign in</button>
      </form>
      <div class="text-muted small mt-3 pt-2 border-top" style="font-size:0.75rem;">
        Prototype workflow only. Accounts lock after 5 failed attempts (unlockable via Admin Users). Forced password change applies on first login for newly created admins.
      </div>
    `);

    const pwdInput = document.getElementById('loginPassword');
    document.getElementById('toggleLoginPwd').addEventListener('click', () => {
      const isPwd = pwdInput.type === 'password';
      pwdInput.type = isPwd ? 'text' : 'password';
    });

    document.getElementById('fillDemoCredsBtn').addEventListener('click', () => {
      document.getElementById('loginEmail').value = 'admin@fdms-demo.example';
      document.getElementById('loginPassword').value = 'Demo@123';
    });

    document.getElementById('loginForm').addEventListener('submit', e => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim();
      const pwd = document.getElementById('loginPassword').value;
      const remember = document.getElementById('loginRemember').checked;
      const errEl = document.getElementById('loginError');

      if (!global.ValidationService.isEmail(email) || !pwd) {
        errEl.textContent = 'Please enter a valid email and password.';
        errEl.classList.remove('d-none');
        return;
      }

      const res = global.AuthService.login(email, pwd, remember);
      if (!res.ok) {
        errEl.textContent = res.error;
        errEl.classList.remove('d-none');
        return;
      }

      if (res.mustChangePassword) {
        global.Router.navigate('/settings/password');
      } else {
        global.Router.navigate('/dashboard');
      }
    });
  }, { public: true });

  // SCREEN 02: Forgot Password
  global.Router.register('/forgot-password', ({ renderAuthShell }) => {
    renderAuthShell(`
      ${authHeaderHtml('Forgot password')}
      <p class="text-muted small mb-3">Enter your registered admin email address to receive a demonstration 6-digit OTP.</p>
      <div id="forgotErr" class="alert alert-danger py-2 small d-none"></div>
      <form id="forgotForm" novalidate>
        <div class="mb-3">
          <label class="form-label fw-semibold">Registered email*</label>
          <input type="email" class="form-control" id="forgotEmail" placeholder="admin@fdms-demo.example" required>
        </div>
        <div class="d-flex justify-content-between align-items-center gap-2">
          <a href="#/login" class="btn btn-outline-secondary">Back to login</a>
          <button type="submit" class="btn btn-primary fw-semibold">Send OTP</button>
        </div>
      </form>
      <div class="text-muted small mt-3 pt-2 border-top" style="font-size:0.75rem;">
        In this prototype no email is sent; use the code shown on the next screen.
      </div>
    `);

    document.getElementById('forgotForm').addEventListener('submit', e => {
      e.preventDefault();
      const email = document.getElementById('forgotEmail').value.trim();
      const errEl = document.getElementById('forgotErr');
      if (!global.ValidationService.isEmail(email)) {
        errEl.textContent = 'Enter a valid email address.';
        errEl.classList.remove('d-none');
        return;
      }
      global.AuthService.requestOtp(email);
      global.Router.navigate('/verify-otp');
    });
  }, { public: true });

  // SCREEN 03: Verify OTP
  global.Router.register('/verify-otp', ({ renderAuthShell }) => {
    const ch = global.AuthService.getOtpChallenge();
    if (!ch) {
      global.Router.navigate('/forgot-password');
      return;
    }

    renderAuthShell(`
      ${authHeaderHtml('Verify OTP')}
      <div class="alert alert-warning small py-2 mb-3">
        <div class="fw-semibold"><i class="bi bi-key me-1"></i>Prototype Demo OTP</div>
        <div>Use OTP: <strong class="fs-6">${global.UI.esc(ch.otp)}</strong> (Expires in 5 min &middot; Max 5 attempts)</div>
      </div>
      <div id="otpError" class="alert alert-danger py-2 small d-none"></div>
      <form id="otpForm" novalidate>
        <div class="mb-3">
          <label class="form-label fw-semibold">Email (read-only)</label>
          <input type="email" class="form-control" value="${global.UI.esc(ch.email)}" readonly>
        </div>
        <div class="mb-3">
          <label class="form-label fw-semibold">OTP*</label>
          <input type="text" class="form-control text-center fw-bold letter-spacing-2" id="otpCodeInput" maxlength="6" placeholder="6-digit OTP" required>
        </div>
        <div class="d-flex justify-content-between align-items-center gap-2">
          <button type="button" class="btn btn-outline-secondary" id="resendOtpBtn">Resend OTP</button>
          <button type="submit" class="btn btn-primary fw-semibold">Verify</button>
        </div>
      </form>
      <div class="mt-3 text-center">
        <a href="#/login" class="small text-decoration-none">Back to login</a>
      </div>
    `);

    let cooldown = 0;
    const resendBtn = document.getElementById('resendOtpBtn');
    resendBtn.addEventListener('click', () => {
      if (cooldown > 0) return;
      const res = global.AuthService.requestOtp(ch.email);
      global.UI.toast(`New demo OTP generated: ${res.demoOtp}`, 'info');
      cooldown = 60;
      resendBtn.disabled = true;
      const timer = setInterval(() => {
        cooldown--;
        if (cooldown <= 0) {
          clearInterval(timer);
          resendBtn.disabled = false;
          resendBtn.textContent = 'Resend OTP';
        } else {
          resendBtn.textContent = `Resend (${cooldown}s)`;
        }
      }, 1000);
      global.Router.reload();
    });

    document.getElementById('otpForm').addEventListener('submit', e => {
      e.preventDefault();
      const val = document.getElementById('otpCodeInput').value.trim();
      const res = global.AuthService.verifyOtp(val);
      if (!res.ok) {
        const err = document.getElementById('otpError');
        err.textContent = res.error;
        err.classList.remove('d-none');
        return;
      }
      global.Router.navigate('/reset-password');
    });
  }, { public: true });

  // SCREEN 04: Reset Password
  global.Router.register('/reset-password', ({ renderAuthShell }) => {
    const ch = global.AuthService.getOtpChallenge();
    if (!ch || !ch.verified) {
      global.Router.navigate('/forgot-password');
      return;
    }

    renderAuthShell(`
      ${authHeaderHtml('Reset password')}
      <div id="resetErr" class="alert alert-danger py-2 small d-none"></div>
      <form id="resetForm" novalidate>
        <div class="mb-3">
          <label class="form-label fw-semibold">New password*</label>
          <div class="input-group">
            <input type="password" class="form-control" id="resetNewPwd" required>
            <button type="button" class="btn btn-outline-secondary toggle-pwd" data-target="resetNewPwd"><i class="bi bi-eye"></i></button>
          </div>
          <div class="form-text">Min 8 characters with uppercase, lowercase, number and symbol.</div>
        </div>
        <div class="mb-3">
          <label class="form-label fw-semibold">Confirm password*</label>
          <div class="input-group">
            <input type="password" class="form-control" id="resetConfirmPwd" required>
            <button type="button" class="btn btn-outline-secondary toggle-pwd" data-target="resetConfirmPwd"><i class="bi bi-eye"></i></button>
          </div>
        </div>
        <button type="submit" class="btn btn-primary w-100 fw-semibold">Reset password</button>
      </form>
    `);

    document.querySelectorAll('.toggle-pwd').forEach(btn => {
      btn.addEventListener('click', () => {
        const inp = document.getElementById(btn.getAttribute('data-target'));
        inp.type = inp.type === 'password' ? 'text' : 'password';
      });
    });

    document.getElementById('resetForm').addEventListener('submit', e => {
      e.preventDefault();
      const p1 = document.getElementById('resetNewPwd').value;
      const p2 = document.getElementById('resetConfirmPwd').value;
      const err = document.getElementById('resetErr');

      if (!global.ValidationService.isStrongPassword(p1)) {
        err.textContent = 'Password must be at least 8 characters and include uppercase, lowercase, number, and symbol.';
        err.classList.remove('d-none');
        return;
      }
      if (p1 !== p2) {
        err.textContent = 'Passwords do not match.';
        err.classList.remove('d-none');
        return;
      }
      const res = global.AuthService.resetPassword(p1);
      if (!res.ok) {
        err.textContent = res.error;
        err.classList.remove('d-none');
        return;
      }
      global.UI.toast('Password reset successfully. Please sign in.');
      global.Router.navigate('/login');
    });
  }, { public: true });
})(window);
