(function (global) {
  'use strict';

  // FieldService: the mobile app's data layer (Mobile app, Dec 2026).
  // Every app action that writes data goes through this file, so DATA_CONTRACT.md has one place to follow.
  // S01 adds the session-independent helpers below. Action functions (startRun, submitRequest, ...) arrive in later sessions.
  // The admin panel does not load this file.

  const S = () => global.StorageService;
  const DB_KEY = 'fdms_prototype_db_v2';

  // The logged-in app user's id comes from the app's auth shim (app/js/core/auth-shim.js). Null in the admin panel.
  function currentUserId() {
    const a = global.AuthService;
    return a && typeof a.getCurrentUserId === 'function' ? a.getCurrentUserId() : null;
  }

  function userById(userId) { return userId ? S().getById('users', userId) : null; }

  function me() { return userById(currentUserId()); }

  function myDriver(userId) {
    const uid = userId || currentUserId();
    if (!uid) return null;
    const d = S().peek('driverProfiles').find(x => x.user_id === uid);
    return d ? S().getById('driverProfiles', d.id) : null;
  }

  // Role permission (Settings → Roles & permissions) AND the user-level flag where one exists.
  const USER_FLAGS = { request_vehicle: 'can_request_vehicle', own_transport: 'transport_required' };
  function can(perm, userId) {
    const u = userById(userId || currentUserId());
    if (!u || u.status !== 'Active') return false;
    if (!S().roleCan(u.role, perm)) return false;
    const flag = USER_FLAGS[perm];
    return flag ? u[flag] !== false : true;
  }

  function fullName(u) { return [u.first_name, u.last_name].filter(Boolean).join(' ').trim(); }

  // Seed deliveries have no to_user_id: match "to" against the full name, or the first name when no other user shares it.
  function deliveryIsFor(d, u) {
    if (d.to_user_id) return d.to_user_id === u.id;
    const to = String(d.to || '').trim().toLowerCase();
    if (!to) return false;
    if (to === fullName(u).toLowerCase()) return true;
    const first = String(u.first_name || '').trim().toLowerCase();
    if (to !== first) return false;
    return S().peek('users').filter(x => String(x.first_name || '').trim().toLowerCase() === first).length === 1;
  }

  // The user's inbox: notificationDeliveries addressed to them, newest first.
  function inbox(userId) {
    const u = userById(userId || currentUserId());
    if (!u) return [];
    return S().getAll('notificationDeliveries').filter(d => deliveryIsFor(d, u))
      .sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')) || (b._created_seq || 0) - (a._created_seq || 0));
  }

  function unreadCount(userId) { return inbox(userId).filter(d => !d.read_at).length; }

  function markRead(deliveryId) {
    const d = S().getById('notificationDeliveries', deliveryId);
    if (!d || d.read_at) return d;
    return S().update('notificationDeliveries', deliveryId, { read_at: S().nowTimestamp() });
  }

  function markAllRead(userId) {
    const unread = inbox(userId).filter(d => !d.read_at);
    if (!unread.length) return 0;
    const at = S().nowTimestamp();
    S().batch(() => unread.forEach(d => S().update('notificationDeliveries', d.id, { read_at: at })));
    return unread.length;
  }

  // "Now" is the demo clock, never the device clock.
  function now() {
    return { date: S().getRefDate(), time: S().getNowTime(), minutes: S().getNowMinutes(), stamp: S().nowTimestamp() };
  }

  // Called (debounced 300 ms) when another tab or frame changes the shared demo data. Returns an unsubscribe function.
  const listeners = new Set();
  let timer = null;
  global.addEventListener('storage', e => {
    if (e.key !== DB_KEY && e.key !== null) return;
    clearTimeout(timer);
    timer = setTimeout(() => listeners.forEach(cb => { try { cb(); } catch (err) { console.error('Data change handler failed', err); } }), 300);
  });
  function onDataChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  global.FieldService = { me, myDriver, can, inbox, unreadCount, markRead, markAllRead, now, onDataChange };
})(window);
