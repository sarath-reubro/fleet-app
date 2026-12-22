(function (global) {
  'use strict';

  // App session on top of AppAuth (auth-shim.js). The password check, lockout and password changes are FieldService actions (S02);
  // this file only keeps who is logged in on this phone.
  const S = () => global.StorageService;
  const APP_ROLES = ['Department Head', 'Driver', 'Production Manager', 'Management']; // v1.1: no Employee login

  // The logged-in user, re-read from the shared data every time. A user who was deleted, made inactive
  // or given a role the app does not serve is logged out.
  function user() {
    const id = global.AppAuth.read() && global.AppAuth.read().user_id;
    if (!id) return null;
    const u = S().getById('users', id);
    if (!u || u.status !== 'Active' || u.app_access === false || !APP_ROLES.includes(u.role)) { global.AppAuth.clear(); return null; }
    return u;
  }

  function driver() {
    const u = user();
    return u ? global.FieldService.myDriver(u.id) : null;
  }

  function newPerson(id) {
    if (global.AppPush && (global.AppAuth.read() || {}).user_id !== id) global.AppPush.reset();
  }

  // Presenter panel: one click logs in as that person (no password; the demo password is Demo@123).
  function loginAs(userId, via) {
    const u = S().getById('users', userId);
    if (!u || u.status !== 'Active' || u.app_access === false || !APP_ROLES.includes(u.role)) return false;
    newPerson(u.id);
    global.AppAuth.write({ user_id: u.id, via: via || 'presenter', at: S().nowTimestamp() });
    return true;
  }

  // The login form (A01): FieldService checks the password and writes the lockout fields; on success the session starts here.
  function loginWithPassword(email, password) {
    const res = global.FieldService.login(email, password);
    if (!res.ok) return res;
    newPerson(res.user.id);
    global.AppAuth.write({ user_id: res.user.id, via: 'password', at: S().nowTimestamp() });
    return res;
  }

  function logout() {
    global.FieldService.logout();
    global.AppAuth.clear();
    if (global.AppPush) global.AppPush.reset();
  }

  global.AppSession = { APP_ROLES, user, driver, loginAs, loginWithPassword, logout };
})(window);
