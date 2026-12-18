(function (global) {
  'use strict';

  const SESSION_KEY = 'fdms11_demo_session';
  const OTP_KEY = 'fdms11_demo_otp_challenge';

  function getSession() {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function getCurrentAdmin() {
    const sess = getSession();
    if (!sess || !sess.admin_id) return null;
    const admin = global.StorageService.getById('admins', sess.admin_id);
    if (!admin || admin.status !== 'Active') {
      logout(true);
      return null;
    }
    return admin;
  }

  function isAuthenticated() {
    return !!getCurrentAdmin();
  }

  function login(email, password, rememberMe = false) {
    const normEmail = String(email || '').trim().toLowerCase();
    const admins = global.StorageService.getAll('admins');
    const admin = admins.find(a => String(a.email).toLowerCase() === normEmail);

    if (!admin) {
      return { ok: false, error: 'Invalid email or password.' };
    }
    if (admin.status !== 'Active') {
      return { ok: false, error: 'This admin account is deactivated. Contact an active administrator.' };
    }
    if (admin.locked_until) {
      return { ok: false, error: `Account is locked due to repeated failed attempts (locked until ${admin.locked_until.replace('T', ' ')}). An active admin can unlock it.` };
    }
    if (admin.password_demo !== password) {
      const attempts = (admin.failed_login_attempts || 0) + 1;
      const patch = { failed_login_attempts: attempts };
      if (attempts >= 5) {
        patch.locked_until = global.StorageService.getRefDate() + 'T23:59:00';
      }
      global.StorageService.update('admins', admin.id, patch);
      if (attempts >= 5) {
        return { ok: false, error: 'Account locked after 5 failed attempts. Another admin can unlock this account.' };
      }
      return { ok: false, error: `Invalid email or password. (${5 - attempts} attempt(s) remaining before lock)` };
    }

    global.StorageService.update('admins', admin.id, {
      failed_login_attempts: 0,
      locked_until: null,
      last_login: global.StorageService.nowTimestamp()
    });

    const sessionPayload = JSON.stringify({ admin_id: admin.id, email: admin.email, login_at: Date.now() });
    if (rememberMe) {
      localStorage.setItem(SESSION_KEY, sessionPayload);
      sessionStorage.removeItem(SESSION_KEY);
    } else {
      sessionStorage.setItem(SESSION_KEY, sessionPayload);
      localStorage.removeItem(SESSION_KEY);
    }

    return { ok: true, admin, mustChangePassword: !!admin.must_change_password };
  }

  function logout(silent = false) {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    if (!silent && global.Router) {
      global.Router.navigate('/login');
    }
  }

  function requestOtp(email) {
    const normEmail = String(email || '').trim().toLowerCase();
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const challenge = {
      email: normEmail,
      otp,
      createdAt: Date.now(),
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
      verified: false
    };
    sessionStorage.setItem(OTP_KEY, JSON.stringify(challenge));
    return { ok: true, demoOtp: otp, message: 'If an account matches this email, a 6-digit demonstration OTP has been generated.' };
  }

  function getOtpChallenge() {
    const raw = sessionStorage.getItem(OTP_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  function verifyOtp(otpInput) {
    const ch = getOtpChallenge();
    if (!ch) return { ok: false, error: 'No active OTP challenge. Please request a new OTP.' };
    if (Date.now() > ch.expiresAt) return { ok: false, error: 'OTP has expired (5 minutes). Please resend OTP.' };
    if (ch.attempts >= 5) return { ok: false, error: 'Maximum verification attempts (5) exceeded. Please request a new OTP.' };

    if (String(otpInput || '').trim() !== ch.otp) {
      ch.attempts += 1;
      sessionStorage.setItem(OTP_KEY, JSON.stringify(ch));
      return { ok: false, error: `Invalid OTP. ${5 - ch.attempts} attempt(s) remaining.` };
    }
    ch.verified = true;
    sessionStorage.setItem(OTP_KEY, JSON.stringify(ch));
    return { ok: true, email: ch.email };
  }

  function resetPassword(newPassword) {
    const ch = getOtpChallenge();
    if (!ch || !ch.verified) return { ok: false, error: 'OTP verification required before resetting password.' };
    const admins = global.StorageService.getAll('admins');
    const admin = admins.find(a => a.email.toLowerCase() === ch.email);
    if (admin) {
      global.StorageService.update('admins', admin.id, {
        password_demo: newPassword,
        must_change_password: false,
        failed_login_attempts: 0,
        locked_until: null
      });
    }
    sessionStorage.removeItem(OTP_KEY);
    return { ok: true };
  }

  function changePassword(currentPassword, newPassword) {
    const admin = getCurrentAdmin();
    if (!admin) return { ok: false, error: 'Not authenticated.' };
    if (admin.password_demo !== currentPassword) {
      return { ok: false, error: 'Current password is incorrect.' };
    }
    global.StorageService.update('admins', admin.id, {
      password_demo: newPassword,
      must_change_password: false
    });
    return { ok: true };
  }

  function updateProfile(patch) {
    const admin = getCurrentAdmin();
    if (!admin) return null;
    const updated = global.StorageService.update('admins', admin.id, patch);
    global.ActivityLogService.log('Settings', 'Update', `Updated own profile (${updated.first_name} ${updated.last_name})`, 'admin', admin.id, []);
    return updated;
  }

  global.AuthService = {
    getCurrentAdmin,
    isAuthenticated,
    login,
    logout,
    requestOtp,
    getOtpChallenge,
    verifyOtp,
    resetPassword,
    changePassword,
    updateProfile
  };
})(window);
