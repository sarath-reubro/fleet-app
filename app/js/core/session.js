(function (global) {
  'use strict';

  // App session on top of AppAuth (auth-shim.js). Password login, lockout and password change arrive in S02 (FieldService.login).
  const S = () => global.StorageService;
  const APP_ROLES = ['Employee', 'Driver', 'Production Manager', 'Management'];

  // The logged-in user, re-read from the shared data every time. A user who was deleted, made inactive
  // or given a role the app does not serve is logged out.
  function user() {
    const id = global.AppAuth.read() && global.AppAuth.read().user_id;
    if (!id) return null;
    const u = S().getById('users', id);
    if (!u || u.status !== 'Active' || !APP_ROLES.includes(u.role)) { global.AppAuth.clear(); return null; }
    return u;
  }

  function driver() {
    const u = user();
    return u ? global.FieldService.myDriver(u.id) : null;
  }

  // Presenter panel: one click logs in as that person (no password; the demo password is Demo@123).
  function loginAs(userId, via) {
    const u = S().getById('users', userId);
    if (!u || u.status !== 'Active' || !APP_ROLES.includes(u.role)) return false;
    global.AppAuth.write({ user_id: u.id, via: via || 'presenter', at: S().nowTimestamp() });
    return true;
  }

  function logout() { global.AppAuth.clear(); }

  global.AppSession = { APP_ROLES, user, driver, loginAs, logout };
})(window);
