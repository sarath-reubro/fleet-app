(function (global) {
  'use strict';

  // The app's stand-in for the admin's AuthService (bible Part 2.4).
  // Loaded BEFORE activity-log-service.js and ops-service.js, so that every log line and release written
  // from the phone names the app user ("Anil (app)"), never the admin.
  // The app session lives in sessionStorage under fdms11_app_session:<slot> (slot from ?slot=, default "main"),
  // so two phones in one tab (demo.html) can be different people. It never touches the admin's fdms11_demo_session.

  const PREFIX = 'fdms11_app_session:';
  const slotRaw = new URLSearchParams(global.location.search).get('slot') || 'main';
  const SLOT = slotRaw.replace(/[^A-Za-z0-9_-]/g, '') || 'main';
  const KEY = PREFIX + SLOT;

  function read() {
    try { return JSON.parse(global.sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function write(sess) { global.sessionStorage.setItem(KEY, JSON.stringify(sess)); }
  function clear() { global.sessionStorage.removeItem(KEY); }
  function clearAll() {
    Object.keys(global.sessionStorage).filter(k => k.startsWith(PREFIX)).forEach(k => global.sessionStorage.removeItem(k));
  }

  function getCurrentUserId() {
    const s = read();
    return (s && s.user_id) || null;
  }

  // Shaped like an admin record, so ActivityLogService and OpsService print "<first> <last> (app)".
  function getCurrentAdmin() {
    const id = getCurrentUserId();
    if (!id || !global.StorageService) return null;
    const u = global.StorageService.getById('users', id);
    if (!u) return null;
    return {
      id: u.id, first_name: u.first_name, last_name: [u.last_name, '(app)'].filter(Boolean).join(' '),
      email: u.email, role: u.role, status: u.status, is_app_user: true
    };
  }

  global.AppAuth = { slot: SLOT, key: KEY, prefix: PREFIX, read, write, clear, clearAll };
  global.AuthService = { getCurrentAdmin, getCurrentUserId, isAuthenticated: () => !!getCurrentUserId() };
})(window);
