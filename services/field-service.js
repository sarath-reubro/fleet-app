(function (global) {
  'use strict';

  // FieldService: the mobile app's data layer (Mobile app, Dec 2026).
  // Every app action that writes data goes through this file, so DATA_CONTRACT.md has one place to follow.
  // S01: session-independent helpers. S02: account (login, passwords), not travelling, vehicle requests, my transport.
  // S03: the driver's day, runs and trip sheets (start, reached, job done, POD, waiting/returning, finish, delays, flags).
  // S04: vehicle, odometer, vehicle issues, on-call availability, the daily trip sheet and hours. S05: production manager trips, requests, releases and the chart.
  // The admin panel does not load this file.

  const S = () => global.StorageService;
  const DB_KEY = 'fdms11_prototype_db';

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
    if (!u || u.status !== 'Active' || u.app_access === false) return false;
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
    // Older requester deliveries include the request number in the text instead of a user ID.
    if (/^request_(approved|rejected)$/.test(d.event)) {
      const requestId = d.related_type === 'vehicleRequest' ? d.related_id
        : `${d.title || ''} ${d.message || ''}`.match(/\bREQ-\d+\b/)?.[0];
      const requester = requestId && S().getById('vehicleRequests', requestId)?.requester_id;
      if (requester) return requester === u.id;
    }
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

// ================================================================== S02
  const V = () => global.ValidationService;
  const E = () => global.DailyTransportEngine;
  const stamp = () => S().nowTimestamp();
  // v1.1: employees no longer log in (records only, app_access false); department heads do.
  const APP_ROLES = ['Department Head', 'Driver', 'Production Manager', 'Management'];
  const RS = () => global.RequestService;
  const fail = (error, field) => ({ ok: false, error, field: field || null });
  const norm = (v) => String(v || '').trim();
  // Newest first. Two records can carry the same second on the demo clock; then the one made last is the newest.
  const newestFirst = (field) => (a, b) => String(b[field] || '').localeCompare(String(a[field] || '')) || (b._created_seq || 0) - (a._created_seq || 0);
  const nameOf = (u) => (u ? fullName(u) : '');

  // ---------------------------------------------------------------- Account (bible Part 2.4; mirrors services/authentication-service.js)
  const DEMO_PASSWORD = 'Demo@123';
  const MAX_ATTEMPTS = 5;            // as the admin: 5 wrong passwords lock the account
  const CODE_TTL_MS = 5 * 60 * 1000; // as the admin's requestOtp: the code lasts 5 minutes, 5 tries

  function findUserByEmail(email) {
    const e = norm(email).toLowerCase();
    if (!e) return null;
    return S().peek('users').find(u => String(u.email || '').trim().toLowerCase() === e) || null;
  }

  // appCredentials {id, user_id, password, updated_at}. No record = the demo password.
  function credentialOf(userId) { return S().peek('appCredentials').find(c => c.user_id === userId) || null; }
  function passwordOf(userId) { const c = credentialOf(userId); return c ? c.password : DEMO_PASSWORD; }
  function setPassword(userId, password) {
    const c = credentialOf(userId);
    if (c) return S().update('appCredentials', c.id, { password, updated_at: stamp() });
    return S().create('appCredentials', { user_id: userId, password, updated_at: stamp() }, 'APC');
  }

  // Checks the password and writes the lockout fields exactly as the admin login does.
  // The app keeps its own session (sessionStorage); this only answers yes or no and updates the user record.
  function login(email, password) {
    if (!norm(email)) return fail('Enter your email.', 'email');
    if (!V().isEmail(email)) return fail('Enter a valid email address.', 'email');
    if (!password) return fail('Enter your password.', 'password');
    const u = findUserByEmail(email);
    if (!u) return fail('Wrong email or password.', 'password');
    // v1.1: employees are records without a login (app_access false); no app role is web-panel only.
    if (u.app_access === false || !APP_ROLES.includes(u.role)) return fail('This account has no app access. Ask your administrator.', 'form');
    if (u.status !== 'Active') return fail('Your account is not active. Contact your administrator.', 'form');
    if (u.locked_until) return { ...fail(`Your account is locked after ${MAX_ATTEMPTS} wrong passwords. Ask your administrator to unlock it.`, 'form'), locked: true };
    if (passwordOf(u.id) !== password) {
      const attempts = (u.failed_login_attempts || 0) + 1;
      const patch = { failed_login_attempts: attempts };
      if (attempts >= MAX_ATTEMPTS) patch.locked_until = S().getRefDate() + 'T23:59:00';
      S().update('users', u.id, patch);
      if (attempts >= MAX_ATTEMPTS) return { ...fail(`Your account is now locked after ${MAX_ATTEMPTS} wrong passwords. Ask your administrator to unlock it.`, 'form'), locked: true };
      const left = MAX_ATTEMPTS - attempts;
      return fail(`Wrong email or password. ${left} ${left === 1 ? 'try' : 'tries'} left before the account locks.`, 'password');
    }
    S().update('users', u.id, { failed_login_attempts: 0, locked_until: null, last_login: stamp() });
    return { ok: true, user: S().getById('users', u.id), mustChangePassword: !!u.must_change_password };
  }

  // Nothing is stored for a logout in the prototype (the app clears its own session). The real API revokes the token.
  function logout() { return { ok: true }; }

  function passwordProblem(pw) {
    if (!V().isStrongPassword(pw)) return 'Use at least 8 characters with a capital letter, a small letter, a number and a symbol.';
    return null;
  }

  // forced: the first-login change (users.must_change_password). The user has just typed the temporary password.
  function changePassword(currentPassword, newPassword, { forced = false } = {}) {
    const u = me();
    if (!u) return fail('Log in again to change your password.', 'form');
    const skipCurrent = forced && u.must_change_password;
    if (!skipCurrent && passwordOf(u.id) !== currentPassword) return fail('Your current password is not right.', 'current');
    const p = passwordProblem(newPassword);
    if (p) return fail(p, 'next');
    if (newPassword === passwordOf(u.id)) return fail('Choose a password that is different from the current one.', 'next');
    S().batch(() => {
      setPassword(u.id, newPassword);
      S().update('users', u.id, { must_change_password: false });
    });
    return { ok: true };
  }

  // Forgot password: email → 6-digit code → new password. The code lives in this phone's sessionStorage (as the admin's OTP).
  function codeKey() { return 'fdms11_app_otp:' + ((global.AppAuth && global.AppAuth.slot) || 'main'); }
  function readChallenge() { try { return JSON.parse(global.sessionStorage.getItem(codeKey()) || 'null'); } catch (e) { return null; } }
  function writeChallenge(ch) { global.sessionStorage.setItem(codeKey(), JSON.stringify(ch)); }

  function requestCode(email) {
    if (!norm(email)) return fail('Enter your email.', 'email');
    if (!V().isEmail(email)) return fail('Enter a valid email address.', 'email');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const now = Date.now();
    writeChallenge({ email: norm(email).toLowerCase(), code, createdAt: now, expiresAt: now + CODE_TTL_MS, attempts: 0, verified: false });
    return { ok: true, demoCode: code, message: 'If an account matches this email, a 6-digit code has been sent to it.' };
  }

  function getChallenge() { return readChallenge(); }

  function verifyCode(code) {
    const ch = readChallenge();
    if (!ch) return fail('Ask for a new code first.', 'code');
    if (Date.now() > ch.expiresAt) return fail('This code has expired. Ask for a new one.', 'code');
    if (ch.attempts >= MAX_ATTEMPTS) return fail('Too many wrong codes. Ask for a new one.', 'code');
    if (norm(code) !== ch.code) {
      ch.attempts += 1;
      writeChallenge(ch);
      const left = MAX_ATTEMPTS - ch.attempts;
      return fail(left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask for a new one.', 'code');
    }
    ch.verified = true;
    writeChallenge(ch);
    return { ok: true, email: ch.email };
  }

  // As the admin's resetPassword: also clears must_change_password and the lockout.
  function resetPassword(newPassword) {
    const ch = readChallenge();
    if (!ch || !ch.verified) return fail('Check the code from your email first.', 'form');
    const p = passwordProblem(newPassword);
    if (p) return fail(p, 'next');
    const u = findUserByEmail(ch.email);
    if (u && APP_ROLES.includes(u.role)) {
      S().batch(() => {
        setPassword(u.id, newPassword);
        S().update('users', u.id, { must_change_password: false, failed_login_attempts: 0, locked_until: null });
      });
    }
    global.sessionStorage.removeItem(codeKey());
    return { ok: true, email: ch.email };
  }

  // ---------------------------------------------------------------- Help (Me → Help)
  // The administrator's phone: Settings → Company, or else the first active administrator (seed values are placeholders).
  function helpContact() {
    const co = (S().peekSettings().company) || {};
    const admin = S().peek('admins').find(a => a.status === 'Active' && a.phone);
    return { company: co.name || '', phone: co.phone || (admin ? admin.phone : ''), email: co.email || (admin ? admin.email : ''), name: admin ? [admin.first_name, admin.last_name].filter(Boolean).join(' ') : '' };
  }

  // ---------------------------------------------------------------- Not travelling (mirrors pages/users/users.js, the user view's absence form)
  function myAbsences(userId) {
    const uid = userId || currentUserId();
    const ref = S().getRefDate();
    return S().peek('employeeAbsences').filter(a => a.user_id === uid && a.status !== 'Cancelled' && a.to_date >= ref)
      .sort((a, b) => a.from_date.localeCompare(b.from_date)).map(a => ({ ...a }));
  }

  function rangeText(from, to) {
    return from === to ? V().formatDayShort(from) : `${V().formatDayShort(from)} to ${V().formatDayShort(to)}`;
  }

  function markNotTravelling(userId, fromDate, toDate, reason) {
    const u = userById(userId || currentUserId());
    if (!u || u.status !== 'Active') return fail('Log in again.', 'form');
    if (!can('own_transport', u.id)) return fail('You do not have company transport.', 'form');
    const ref = S().getRefDate();
    const from = norm(fromDate); const to = norm(toDate || fromDate); const why = norm(reason);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return fail('Choose the first day.', 'from');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) return fail('Choose the last day.', 'to');
    if (from < ref) return fail('Choose today or a later day.', 'from');
    if (to < from) return fail('The last day must be on or after the first day.', 'to');
    if (S().daysBetween(from, to) > 60) return fail('Choose 60 days or fewer. For longer, ask your administrator.', 'to');
    if (!why) return fail('Choose a reason.', 'reason');
    const clash = myAbsences(u.id).find(a => a.from_date <= to && a.to_date >= from);
    if (clash) return fail(`You are already marked not travelling ${rangeText(clash.from_date, clash.to_date)}.`, 'from');
    const name = nameOf(u);
    let rec = null;
    S().batch(() => {
      rec = S().create('employeeAbsences', { user_id: u.id, from_date: from, to_date: to, reason: why, status: 'Active', created_by: `${name} (app)` }, 'ABS');
      E().syncFutureRuns();
      // Same wording as the admin's user view.
      global.ActivityLogService.log('Users', 'Update', `${u.first_name} ${u.last_name} not travelling ${from} to ${to}: ${why}`, 'user', u.id, []);
      global.NotificationService.notify('Not travelling', `${name} is not travelling ${rangeText(from, to)}: ${why}. Marked from the app.`, 'user', u.id);
    });
    return { ok: true, absence: rec };
  }

  function cancelNotTravelling(absenceId) {
    const a = S().getById('employeeAbsences', absenceId);
    const uid = currentUserId();
    if (!a || a.user_id !== uid) return fail('This entry was not found.', 'form');
    if (a.status === 'Cancelled') return { ok: true, absence: a };
    const u = userById(uid);
    const name = nameOf(u);
    let rec = null;
    S().batch(() => {
      rec = S().update('employeeAbsences', a.id, { status: 'Cancelled' });
      E().syncFutureRuns();
      global.ActivityLogService.log('Users', 'Update', `${name} travelling again ${a.from_date} to ${a.to_date} (cancelled "not travelling": ${a.reason})`, 'user', uid, []);
      global.NotificationService.notify('Travelling again', `${name} cancelled "not travelling" ${rangeText(a.from_date, a.to_date)}. Back on the transport chart.`, 'user', uid);
    });
    return { ok: true, absence: rec };
  }

  // ---------------------------------------------------------------- My transport (read model; bible S02 A09)
  // Materialised runs: dailyTransportRunPassengers. Not generated yet: DailyTransportEngine projections.
  // A person who is not travelling is left out of the run by the engine; the plan (includeAbsent) still shows the day.
  // A driver is never a passenger on the run they drive.
  let transportCache = { key: null, value: null };

  function runStops(runId) {
    return S().peek('dailyTransportRunStops').filter(s => s.run_id === runId).sort((a, b) => Number(a.sequence) - Number(b.sequence));
  }

  function latestRunDelay(run) {
    return S().peek('dailyTransportRunDelays').filter(d => d.run_id === run.id && String(d.reported_at || '').slice(0, 10) === run.date)
      .sort(newestFirst('reported_at'))[0] || null;
  }

  function stopView(stop, fallback) {
    if (stop) return { sequence: stop.sequence, location_id: stop.location_id, name: S().getLocationName(stop.location_id), planned_time: stop.planned_time, actual_time: stop.actual_time || null, reached: stop.status === 'Reached' };
    if (fallback && fallback.location_id) return { sequence: fallback.sequence, location_id: fallback.location_id, name: S().getLocationName(fallback.location_id), planned_time: fallback.time, actual_time: null, reached: false };
    return null;
  }

  function liveState(run, stops, drop) {
    if (run.status === 'Cancelled') return { key: 'cancelled', label: 'Cancelled', tone: 'danger', detail: run.cancel_reason || '' };
    if (drop && drop.reached) return { key: 'arrived', label: 'Arrived', tone: 'success', detail: drop.actual_time ? `Reached ${drop.name} at ${V().formatTimeOnly(drop.actual_time)}` : '' };
    if (run.status === 'Completed') return { key: 'arrived', label: 'Arrived', tone: 'success', detail: run.actual_end ? `Run finished at ${V().formatTimeOnly(run.actual_end)}` : '' };
    if (run.status === 'On Trip') {
      const last = [...stops].reverse().find(s => s.status === 'Reached');
      return { key: 'onway', label: 'On the way', tone: 'info', detail: last ? `Reached ${S().getLocationName(last.location_id)} at ${V().formatTimeOnly(last.actual_time)}` : (run.actual_start ? `Started at ${V().formatTimeOnly(run.actual_start)}` : '') };
    }
    return { key: 'scheduled', label: 'Scheduled', tone: '', detail: '' };
  }

  function myTransport(userId, fromDate, toDate) {
    const u = userById(userId || currentUserId());
    if (!u) return [];
    const ref = S().getRefDate();
    const from = fromDate || ref;
    const to = toDate || V().addDaysToDate(ref, 7);
    const key = [S().getVersion(), u.id, from, to, ref, S().getNowTime()].join('|');
    if (transportCache.key === key) return transportCache.value;

    const drv = myDriver(u.id);
    const myPax = S().peek('dailyTransportRunPassengers').filter(p => p.user_id === u.id);
    const out = [];
    E().getRunsBetween(from, to).forEach(run => {
      if (drv && run.driver_id === drv.id) return;
      const pax = run.is_projected ? null : myPax.find(p => p.run_id === run.id);
      let plan = null;
      if (!pax) {
        if (!run.timetable_id) return;
        plan = E().expandTimetablePassengers(run.timetable_id, run.date, { includeAbsent: true }).find(p => p.user_id === u.id);
        if (!plan) return;
        if (!run.is_projected && !plan.absent && run.status !== 'Cancelled') return; // the run was changed by hand and I am not on it
      }
      const stops = run.is_projected ? [] : runStops(run.id);
      const pickup = pax ? stopView(stops.find(s => Number(s.sequence) === Number(pax.pickup_stop_seq)))
        : (stopView(stops.find(s => Number(s.sequence) === Number(plan.pickup_stop_seq))) || stopView(null, { sequence: plan.pickup_stop_seq, location_id: plan.pickup_location_id, time: plan.pickup_time }));
      const drop = pax ? stopView(stops.find(s => Number(s.sequence) === Number(pax.dropoff_stop_seq)))
        : (stopView(stops.find(s => Number(s.sequence) === Number(plan.dropoff_stop_seq))) || stopView(null, { sequence: plan.dropoff_stop_seq, location_id: plan.dropoff_location_id, time: plan.dropoff_time }));
      let state;
      if (plan && plan.absent) state = { key: 'absent', label: 'Not travelling', tone: 'warning', detail: plan.absence_reason || '' };
      else if (run.is_projected) state = { key: 'scheduled', label: 'Scheduled', tone: '', detail: '' };
      else state = liveState(run, stops, drop);
      let delay = null;
      if (!run.is_projected && ['scheduled', 'onway'].includes(state.key)) {
        const d = latestRunDelay(run);
        if (d) delay = { id: d.id, minutes: Number(d.estimated_minutes) || 0, reason: d.reason || '', note: d.description || '', revised_arrival: d.revised_arrival || null, stop_sequence: d.stop_sequence, reported_at: d.reported_at };
      }
      const driver = run.driver_id ? S().getDriverWithUser(run.driver_id) : null;
      const vehicle = run.vehicle_id ? S().getById('vehicles', run.vehicle_id) : null;
      out.push({
        id: run.id, run_number: run.run_number, is_projected: !!run.is_projected, date: run.date, name: run.name, run_type: run.run_type,
        status: run.status, planned_start: run.planned_start, planned_end: run.planned_end,
        pickup, drop, state, delay,
        absent: state.key === 'absent', absence_reason: plan && plan.absent ? plan.absence_reason : '',
        vehicle: vehicle ? { id: vehicle.id, registration_number: vehicle.registration_number, make: vehicle.make, model: vehicle.model, vehicle_type: vehicle.vehicle_type, vehicle_class: vehicle.vehicle_class, photo: vehicle.photo || null } : null,
        driver: driver ? { id: driver.id, name: driver.full_name, phone: driver.phone || '' } : null
      });
    });
    out.sort((a, b) => a.date.localeCompare(b.date) || String((a.pickup && a.pickup.planned_time) || a.planned_start).localeCompare(String((b.pickup && b.pickup.planned_time) || b.planned_start)));
    transportCache = { key, value: out };
    return out;
  }

  // The next ride that has not ended: on the way now, or the next scheduled one.
  function nextRide(userId) {
    return myTransport(userId).find(r => ['onway', 'scheduled'].includes(r.state.key)) || null;
  }

  // ---------------------------------------------------------------- Vehicle requests (fields as seed REQ-0030 / REQ-0031)
  function myRequests(userId) {
    const uid = userId || currentUserId();
    const u = userById(uid);
    if (u && u.role === 'Department Head' && RS()) return RS().requestsFor(RS().actorUser(uid));
    return S().peek('vehicleRequests').filter(r => r.requester_id === uid).map(r => ({ ...r }))
      .sort((a, b) => (b._created_seq || 0) - (a._created_seq || 0));
  }

  // v1.1: the spec 5 table (RequestService.cancelRequest). Pending: cancelled at once. Approved, not started: its stops leave
  // the trip and a trip left with nothing is cancelled. In progress: the trip carries on, the driver gets an urgent "skip".
  // The requester or a head of the request's department may cancel.
  function cancelRequest(requestId, reason) {
    const r = S().getById('vehicleRequests', requestId);
    const u = me();
    if (!r || !u) return fail('This request was not found.', 'form');
    const actor = RS().actorUser(u.id);
    if (!RS().actsForRequester(actor, r)) return fail('This request was not found.', 'form');
    if (!norm(reason)) return fail('Choose a reason.', 'reason');
    const res = RS().cancelRequest(r.id, reason, actor);
    if (!res.ok) return { ...res, field: res.field || 'form' };
    return { ok: true, request: res.request, tripCancelled: res.tripsCancelled.length > 0, mode: res.mode };
  }

  // v1.1 writers. Screens call these; RequestService does the rule. opts.at is the demo clock (the offline outbox replays with it).
  function actorOfMe() {
    const u = me();
    if (!u) return null;
    return RS() ? RS().actorUser(u.id) : null;
  }
  function createRequest(form, opts) {
    const actor = actorOfMe();
    if (!actor) return fail('Log in again.', 'form');
    return RS().createRequest(form, actor, opts);
  }
  function editRequest(requestId, patch, opts) {
    const actor = actorOfMe();
    if (!actor) return fail('Log in again.', 'form');
    return RS().editRequest(requestId, patch, actor, opts);
  }
  function decideChange(changeId, approve, reason, opts) {
    const actor = actorOfMe();
    if (!actor) return fail('Log in again.', 'form');
    return RS().decideChange(changeId, approve, reason, actor, opts);
  }
  function recordBooking(bookingId, details, opts) {
    const actor = actorOfMe();
    if (!actor) return fail('Log in again.', 'form');
    return RS().recordBooking(bookingId, details, actor, opts);
  }
  function markOutsideDone(bookingId, input, opts) {
    const actor = actorOfMe();
    if (!actor) return fail('Log in again.', 'form');
    return RS().markOutsideDone(bookingId, input, actor, opts);
  }
  function cancelOutside(bookingId, reason, opts) {
    const actor = actorOfMe();
    if (!actor) return fail('Log in again.', 'form');
    return RS().cancelOutside(bookingId, reason, actor, opts);
  }
  // A Google result or a pin saved from the phone. An already-saved Google result comes back as the saved place.
  function savePlace(kind, payload) {
    const u = me();
    if (!u) return fail('Log in again.', 'form');
    if (!global.PlaceService) return fail('Places are not available.', 'place');
    const opts = { source: 'app', by: nameOf(u), from: 'app', needs_check: true };
    const body = payload || {};
    const res = kind === 'google'
      ? global.PlaceService.saveGoogleResult(body, opts)
      : global.PlaceService.savePin({ name: body.name, lat: body.latitude != null ? body.latitude : body.lat, lng: body.longitude != null ? body.longitude : body.lng, address: body.address || '' }, opts);
    if (!res || res.ok === false) return { ok: false, error: (res && res.error) || 'Could not save the place.', field: (res && res.field) || 'place' };
    if (res.created && res.location) {
      S().update('locations', res.location.id, { notes: 'Added from the app. The office checks it.' });
      res.location = S().getById('locations', res.location.id);
    }
    return res;
  }

// ================================================================== S03 Driver I: today, trips, runs and trip sheets
  // Every write mirrors the admin's own lines (bible Part 2.6): pages/daily-transport/daily-transport.js ("Driver taps Start",
  // the progress modal) and pages/jobs/jobs.js (the trip detail's on-behalf buttons, POD and "Driver taps Start / Job Done").
  // Driver taps never carry updated_by_admin / added_by_admin. Each action takes opts.at ('YYYY-MM-DDTHH:mm[:ss]', the demo
  // clock by default) so the offline outbox (S04) can replay it with its original time.
  const O = () => global.OpsService;
  const LOG = (...a) => global.ActivityLogService.log(...a);
  const tmin = (t) => V().timeToMinutes(t);
  const hhmm = (m) => V().minutesToTime(m);
  const ACTIVE = (s) => !['Completed', 'Cancelled'].includes(s);

  function atOf(opts) {
    const raw = norm(opts && opts.at) || stamp();
    const s = raw.length === 16 ? raw + ':00' : raw;
    return { stamp: s, date: s.slice(0, 10), time: s.slice(11, 16), minutes: tmin(s.slice(11, 16)) };
  }

  // The logged-in driver, or a failure the screen can show.
  function driverCtx() {
    const u = me();
    if (!u || u.status !== 'Active') return { error: fail('Log in again.', 'form') };
    if (!can('driver_functions', u.id)) return { error: fail('Driver screens are switched off for your role. Ask your administrator.', 'form') };
    const d = myDriver(u.id);
    if (!d) return { error: fail('Your driver profile was not found. Ask your administrator.', 'form') };
    return { u, d, name: S().getDriverName(d.id) };
  }

  const shortRunName = (run) => String(run.name || 'Staff run').split(' – ')[0];
  const tripNo = (job) => job.trip_number || job.job_number || job.id;
  const tripLog = (jobId, event, at) => S().create('jobStatusLogs', { job_id: jobId, time: at.stamp, event }, 'JSL');
  const lcFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  // Typed text loses its closing full stop, and a sentence that ends in a name such as "Sreejith P.C." gets no second one.
  const noDot = (s) => String(s || '').replace(/[.\s]+$/, '');
  const dot = (s) => (/[.!?]$/.test(s) ? s : s + '.');
  const locOf = (id) => S().getById('locations', id);
  const mapsHref = (loc) => (loc && loc.latitude !== null && loc.latitude !== undefined && loc.latitude !== '' && loc.longitude !== null && loc.longitude !== undefined && loc.longitude !== ''
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc.latitude + ',' + loc.longitude)}` : null);

  // Category icon (bible S03 D02): the seed categories have no icon field, so the name decides.
  function categoryIcon(cat) {
    const n = String((cat && cat.name) || '').toLowerCase();
    if (/airport/.test(n)) return 'airplane';
    if (/hospital/.test(n)) return 'hospital';
    if (/purchase/.test(n)) return 'cart';
    if (/collection/.test(n)) return 'box-arrow-in-down';
    if (/delivery/.test(n)) return 'box-seam';
    if (/office/.test(n)) return 'briefcase';
    if (/employee|staff/.test(n)) return 'people';
    return cat && cat.classification === 'Goods' ? 'truck' : 'car-front';
  }

  // ---------------------------------------------------------------- Read models
  // A run record; a projected id (not generated yet) gives the plan, read-only.
  function findRun(runId) {
    if (!runId) return null;
    if (String(runId).startsWith('PROJ__')) {
      const date = String(runId).split('__')[2];
      return E().getRunsBetween(date, date).find(r => r.id === runId) || null;
    }
    return S().getById('dailyTransportRuns', runId);
  }

  function personRow(userId) {
    const u = userById(userId);
    return { id: userId, name: u ? fullName(u) : S().getUserFullName(userId), phone: u ? u.phone || '' : '' };
  }

  function runStopsAndPax(run) {
    if (run.is_projected) {
      const tt = S().peek('timetables').find(t => t.id === run.timetable_id);
      const plan = tt ? E().buildPlan(tt, run.date) : { stops: [], passengers: [] };
      return { stops: plan.stops.map(s => ({ ...s, id: `${run.id}__${s.sequence}`, actual_time: null, status: 'Pending' })), pax: plan.passengers };
    }
    return { stops: runStops(run.id).map(s => ({ ...s })), pax: S().peek('dailyTransportRunPassengers').filter(p => p.run_id === run.id) };
  }

  // What the driver does next on a run: Start (it marks the first stop reached, as the admin's "Driver taps Start"), then
  // Reached for each stop in order (bible Q3: no skipping). The last stop completes the run.
  // Start is offered any time on the duty's date (bible Part 2.10); more than 30 minutes early, the confirm sheet asks first.
  // Hours early, the big button carries the planned time ("Planned 18:00 · from MSPV").
  function startSub(planned, from) {
    const early = planned && tmin(planned) - S().getNowMinutes() > 30;
    return [early ? `Planned ${planned}` : '', from ? (early ? `from ${from}` : `From ${from}`) : ''].filter(Boolean).join(' · ');
  }

  function runNext(run, stops) {
    if (!run || !ACTIVE(run.status) || !run.driver_id) return null;
    if (run.status !== 'On Trip') {
      if (run.date !== S().getRefDate()) return { key: 'wait', label: `Starts ${V().formatDayShort(run.date)} at ${run.planned_start}`, disabled: true };
      return { key: 'start', label: 'Start run', sub: startSub(run.planned_start, stops[0] ? S().getLocationName(stops[0].location_id) : ''), stop: stops[0] || null };
    }
    const next = stops.find(s => s.status !== 'Reached');
    if (!next) return null;
    return { key: 'reach', label: `Reached ${S().getLocationName(next.location_id)}`, sub: `Planned ${next.planned_time}`, stop: next, last: stops.filter(s => s.status !== 'Reached').length === 1 };
  }

  function runView(runId) {
    const run = findRun(runId);
    if (!run) return null;
    const { stops, pax } = runStopsAndPax(run);
    // Without names a run has the timetable's expected number: getting on at the pick-ups, off at the drop-offs (spec 12).
    const expected = pax.length ? 0 : O().runPassengerCount(run);
    const view = stops.map(s => {
      const loc = locOf(s.location_id);
      return {
        ...s, name: S().getLocationName(s.location_id), maps: mapsHref(loc), expected: expected && /pick|drop/i.test(s.activity || '') ? expected : 0,
        on: pax.filter(p => Number(p.pickup_stop_seq) === Number(s.sequence)).map(p => personRow(p.user_id)),
        off: pax.filter(p => Number(p.dropoff_stop_seq) === Number(s.sequence)).map(p => personRow(p.user_id))
      };
    });
    const delays = run.is_projected ? [] : S().peek('dailyTransportRunDelays').filter(d => d.run_id === run.id).sort(newestFirst('reported_at'));
    return {
      kind: 'run', run, stops: view, passengers: pax.length, expected, next: runNext(run, view),
      reached: view.filter(s => s.status === 'Reached').length,
      delay: delays[0] || null, delays,
      handovers: (run.assignment_history || []).filter(h => h.type === 'Hand-over'),
      flag: run.driver_flag || null,
      vehicle: run.vehicle_id ? S().getById('vehicles', run.vehicle_id) : null
    };
  }

  function pointDone(p) { return p.kind === 'task' ? !!(p.completed_at || p.status === 'Completed' || p.status === 'Cancelled') : !!(p.reached_at || p.status === 'Reached'); }
  function isDeliveryTask(t) { return t.activity === 'deliver' || /deliver/i.test(`${t.instructions || ''} ${t.description || ''}`); }
  // A stop of the trip as the driver sees it: whose it is, who to call there, and what happened to it.
  function taskPoint(t) {
    const req = t.request_id ? S().getById('vehicleRequests', t.request_id) : null;
    return { ...t, kind: 'task', label: t.description || t.instructions || 'Task', activity_label: RS().ACTIVITIES[t.activity] || t.instructions || '',
      department: req ? RS().departmentName(req.department_id) : '', fixed: !!(req && RS().isFixedStop && RS().isFixedStop(t)),
      cancelled: t.status === 'Cancelled', outcome_label: t.outcome ? RS().OUTCOMES[t.outcome] : '',
      moved_from: t.moved_from_location_id ? S().getLocationName(t.moved_from_location_id) : '' };
  }

  function tripPoints(job) {
    return [
      ...S().peek('jobPickupPoints').filter(p => p.job_id === job.id).map(p => ({ ...p, kind: 'pickup', label: p.instructions || 'Pick-up' })),
      ...S().peek('jobTasks').filter(t => t.job_id === job.id && !t.trip_point).map(taskPoint)
    ].sort((a, b) => Number(a.sequence) - Number(b.sequence)).map(p => ({ ...p, name: S().getLocationName(p.location_id), maps: mapsHref(locOf(p.location_id)), done: pointDone(p) }));
  }

  // What the driver does next on a trip sheet: Start → Reached and Job Done for each stop (any order; the button offers the
  // first open one; a stop on hold is skipped; a stop the phone already saw by GPS goes straight to Job Done) → Waiting or Returning to <place> when the trip asks for it → Finish trip. Goods: a delivery task and Finish
  // need a proof of delivery (bible Q6).
  function tripNext(job, points, isGoods) {
    if (!job || !ACTIVE(job.status)) return null;
    if (job.status !== 'On Trip') {
      const at = (job.planned_start || '').slice(11, 16);
      if (job.date !== S().getRefDate()) return { key: 'wait', label: `Starts ${V().formatDayShort(job.date)} at ${at}`, disabled: true };
      return { key: 'start', label: 'Start trip', sub: startSub(at, S().getLocationName(job.start_location_id)) };
    }
    const pending = points.filter(p => !p.done && !p.on_hold);
    if (pending.length) {
      const p = pending[0];
      if (p.kind === 'pickup') return { key: 'reach', label: `Reached ${p.name}`, sub: p.label, point: p };
      if (!p.reached_at && !p.gps_arrived_at) return { key: 'arrive', label: `Reached ${p.name}`, sub: p.label, point: p };
      return { key: 'task', label: 'Job Done', sub: p.label, point: p, needsPod: isGoods && isDeliveryTask(p) };
    }
    if (job.destination_action === 'Wait at Destination' && !job.driver_phase) return { key: 'phase', phase: 'Waiting', label: 'Waiting at destination', sub: S().getLocationName(job.end_location_id) };
    if (job.destination_action === 'Return to Base' && !job.driver_phase) return { key: 'phase', phase: 'Returning', label: `Returning to ${S().getLocationName(job.return_location_id || job.start_location_id)}`, sub: 'After the drop' };
    return { key: 'finish', label: 'Finish trip', sub: `Job Done at ${S().getLocationName(job.end_location_id)}`, needsPod: isGoods && !job.pod };
  }

  // Everyone whose request is on the trip, with the department: a combined trip has several.
  function tripRequesters(job) {
    return RS().requestIdsOfTrip(job).map(id => S().getById('vehicleRequests', id)).filter(r => r && r.requester_id && r.status !== 'Cancelled')
      .map(r => ({ ...personRow(r.requester_id), request_id: r.id, department: RS().departmentName(r.department_id) }));
  }

  function tripView(jobId) {
    const job = S().getById('jobs', jobId);
    if (!job) return null;
    const cat = S().getById('tripTypes', job.trip_type_id);
    const isGoods = (job.vehicle_class || (cat && cat.classification)) === 'Goods';
    const points = tripPoints(job);
    const req = job.vehicle_request_id ? S().getById('vehicleRequests', job.vehicle_request_id) : null;
    return {
      kind: 'trip', job, cat, isGoods, icon: categoryIcon(cat),
      isAirport: !!(cat && (cat.extra_fields || []).includes('flight_details')),
      points, done: points.filter(p => p.done).length, next: tripNext(job, points, isGoods),
      start: { name: S().getLocationName(job.start_location_id), maps: mapsHref(locOf(job.start_location_id)) },
      dest: { name: S().getLocationName(job.end_location_id), maps: mapsHref(locOf(job.end_location_id)) },
      returnTo: job.destination_action === 'Return to Base' ? S().getLocationName(job.return_location_id || job.start_location_id) : '',
      delays: S().peek('jobDelays').filter(d => d.job_id === job.id).sort(newestFirst('reported_at')),
      request: req, requester: req ? personRow(req.requester_id) : null, requesters: tripRequesters(job),
      endTask: S().peek('jobTasks').find(t => t.job_id === job.id && t.trip_point === 'end' && !t.outcome && t.status !== 'Cancelled') || null,
      changes: S().peek('tripChangeRequests').filter(c => c.job_id === job.id).map(c => ({ ...c })).sort((a, b) => String(a.requested_at).localeCompare(String(b.requested_at))),
      flag: job.driver_flag || null,
      vehicle: job.vehicle_id ? S().getById('vehicles', job.vehicle_id) : null,
      endTime: (job.revised_end || job.expected_end || '').slice(11, 16)
    };
  }

  const paxText = (v) => (v.expected ? `${v.expected} expected` : `${v.passengers} passenger${v.passengers === 1 ? '' : 's'}`);

  // One duty (run or trip) for the Today and Trips lists. Times are minutes relative to the day asked for (OpsService).
  function dutyView(x) {
    const base = { kind: x.kind, id: x.id, ref: x.ref, date: x.date, start: x.start, end: x.end, status: x.status, emergency: x.priority === 'Emergency', projected: !!x.is_projected };
    if (x.kind === 'run') {
      const v = runView(x.id);
      const first = v.stops[0]; const last = v.stops[v.stops.length - 1];
      return { ...base, title: x.run.name, short: shortRunName(x.run), icon: 'bus-front', href: `#/driver/run/${encodeURIComponent(x.id)}`,
        startText: x.run.planned_start, endText: x.run.planned_end,
        sub: first ? `${first.name} → ${last.name} · ${paxText(v)}` : paxText(v),
        progress: { done: v.reached, total: v.stops.length, unit: 'stops' }, next: v.next, delay: v.delay && String(v.delay.reported_at).slice(0, 10) === x.date ? v.delay : null,
        nextPlace: (v.stops.find(s => s.status !== 'Reached') || {}).name || '', vehicle: v.vehicle, flag: v.flag };
    }
    const v = tripView(x.id);
    const j = v.job;
    const stops = v.points.filter(p => p.kind === 'task' && !p.cancelled);
    const deps = [...new Set(v.requesters.map(r => r.department))];
    const places = stops.some(p => p.request_id) ? [...new Set(stops.map(p => p.name))] : [];
    return { ...base, departments: deps, held: stops.filter(p => p.on_hold).length, moved: stops.some(p => p.moved_from && !p.outcome), title: `${v.cat ? v.cat.name : 'Trip'}`, short: v.cat ? v.cat.name : 'Trip', icon: v.icon, href: `#/driver/trip/${encodeURIComponent(x.id)}`,
      startText: (j.planned_start || '').slice(11, 16), endText: v.endTime, revised: !!j.revised_end,
      sub: [places.length ? places.join(' → ') : `${v.start.name} → ${v.dest.name}`, deps.length > 1 ? `${deps.length} departments` : deps[0]].filter(Boolean).join(' · '), progress: v.points.length ? { done: v.done, total: v.points.length, unit: v.points.every(p => p.kind === 'task') ? 'jobs' : 'stops' } : null,
      next: v.next, delay: v.delays[0] || null, nextPlace: (v.points.find(p => !p.done && !p.on_hold) || {}).name || v.dest.name, vehicle: v.vehicle, flag: v.flag, isGoods: v.isGoods, phase: j.driver_phase || null };
  }

  function dutiesFor(driverId, date) {
    return O().getDriverDuties(driverId, date).filter(x => x.status !== 'Cancelled').map(dutyView);
  }

  // Vehicles this driver keeps away from base, and the office's "please bring it back" (open, or answered "Can't now").
  function heldVehicles(driverId) {
    return S().peek('vehicleCustodyLogs').filter(c => c.driver_id === driverId && !c.to).map(c => RS().custodyOf(c.vehicle_id)).filter(Boolean);
  }
  function bringBackFor(driverId) {
    return S().peek('bringBackRequests').filter(b => b.driver_id === driverId && b.status !== 'Done' && (RS().custodyOf(b.vehicle_id) || {}).driver_id === driverId)
      .map(b => ({ ...b, vehicle: S().getById('vehicles', b.vehicle_id), to: S().getLocationName(b.to_location_id) })).sort(newestFirst('asked_at'))
      .filter((b, i, l) => l.findIndex(x => x.vehicle_id === b.vehicle_id) === i);
  }

  // D01: the driver's day at the demo clock.
  //   now: the run or trip on the road, else the one due now, else the next one; overdue: open duties whose time has passed
  //   (the admin Fleet Board shows them as not started); upNext: the rest in time order; done: completed today.
  function driverToday(userId) {
    const d = myDriver(userId);
    if (!d) return null;
    const ref = S().getRefDate();
    const nowMin = S().getNowMinutes();
    const all = dutiesFor(d.id, ref);
    const open = all.filter(x => ACTIVE(x.status));
    const nowDuty = open.find(x => x.status === 'On Trip') || open.find(x => x.start <= nowMin && x.end > nowMin) || open.filter(x => x.start > nowMin).sort((a, b) => a.start - b.start)[0] || null;
    const overdue = open.filter(x => x !== nowDuty && x.end <= nowMin);
    const upNext = open.filter(x => x !== nowDuty && !overdue.includes(x));
    const tomorrow = V().addDaysToDate(ref, 1);
    const tmr = dutiesFor(d.id, tomorrow).filter(x => x.date === tomorrow);
    const win = O().getDutyWindow(d);
    const inWindow = !!(win && ((nowMin >= win.start && nowMin < win.end) || (nowMin + 1440 >= win.start && nowMin + 1440 < win.end)));
    return {
      driver: S().getDriverWithUser(d.id), status: O().getDriverStatusAt(d.id), onCall: O().getDriverOnCallAt(d.id, ref, nowMin),
      partTime: S().isPartTime(d), inWindow, beforeWindow: !!(win && nowMin < win.start), window: { start: d.duty_start, end: d.duty_end },
      weeklyOff: S().isDriverWeeklyOff(d.id, ref), leave: S().hasDriverLeaveOnDate(d.id, ref),
      onBreak: RS().currentBreak(d.id), custody: heldVehicles(d.id), bringBack: bringBackFor(d.id), canBreak: !all.some(x => x.status === 'On Trip') && !S().hasDriverLeaveOnDate(d.id, ref),
      now: nowDuty, overdue, upNext, done: all.filter(x => x.status === 'Completed'),
      tomorrow: { date: tomorrow, runs: tmr.filter(x => x.kind === 'run').length, trips: tmr.filter(x => x.kind === 'trip').length, weeklyOff: S().isDriverWeeklyOff(d.id, tomorrow), leave: S().hasDriverLeaveOnDate(d.id, tomorrow) }
    };
  }

  // D02: runs and trips per day for a segment: today | tomorrow | later (the 6 days after tomorrow) | done (last 7 days).
  function driverTrips(seg, userId) {
    const d = myDriver(userId);
    if (!d) return [];
    const ref = S().getRefDate();
    const day = (n) => V().addDaysToDate(ref, n);
    const ofDay = (date) => dutiesFor(d.id, date).filter(x => x.date === date || (date === ref && x.status === 'On Trip'));
    if (seg === 'tomorrow') return [{ date: day(1), items: ofDay(day(1)) }];
    if (seg === 'later') return [2, 3, 4, 5, 6, 7].map(n => ({ date: day(n), items: ofDay(day(n)) })).filter(g => g.items.length);
    if (seg === 'done') return [0, -1, -2, -3, -4, -5, -6].map(n => ({ date: day(n), items: ofDay(day(n)).filter(x => x.status === 'Completed').reverse() })).filter(g => g.items.length);
    return [{ date: ref, items: ofDay(ref) }];
  }

  // ---------------------------------------------------------------- Shared checks for driver actions
  function myRun(c, runId) {
    let run = findRun(runId);
    if (run && run.is_projected && run.date === S().getRefDate()) run = E().materializeProjectedRun(run.id);
    if (!run || run.is_projected || run.driver_id !== c.d.id) return { error: fail('This run is not assigned to you.', 'form') };
    if (run.status === 'Cancelled') return { error: fail('This run is cancelled.', 'form') };
    return { run };
  }

  function myJob(c, jobId) {
    const job = S().getById('jobs', jobId);
    if (!job || job.driver_id !== c.d.id) return { error: fail('This trip is not assigned to you.', 'form') };
    if (job.status === 'Cancelled') return { error: fail(`${tripNo(job)} is cancelled.`, 'form') };
    return { job };
  }

  // One duty at a time: a driver who is on the road finishes that first.
  function otherOnTrip(c, exceptId) {
    const ref = S().getRefDate();
    // getDriverDuties can hold a status from earlier in the same tick: re-read each record's live status.
    const live = (x) => { const r = x.is_projected ? null : S().getById(x.kind === 'run' ? 'dailyTransportRuns' : 'jobs', x.id); return r ? r.status : x.status; };
    return O().getDriverDuties(c.d.id, ref).find(x => x.id !== exceptId && live(x) === 'On Trip') || null;
  }

  function delayInput(input) {
    const reason = norm(input && input.reason);
    const note = noDot(norm(input && input.note));
    const minutes = Number(input && input.minutes);
    if (!reason) return { error: fail('Choose a reason.', 'reason') };
    if (reason === 'Other' && note.length < 3) return { error: fail('Say what is happening, in a few words.', 'note') };
    if (!Number.isInteger(minutes) || minutes < 1) return { error: fail('Choose how many minutes.', 'minutes') };
    if (minutes > 240) return { error: fail('For more than 4 hours, call the office.', 'minutes') };
    if (note.length > 200) return { error: fail('Keep it under 200 characters.', 'note') };
    return { reason, note, minutes, text: reason === 'Other' ? note : (note ? `${reason}: ${note}` : reason) };
  }

  // ---------------------------------------------------------------- Staff runs (D03)
  // Mirrors daily-transport.js "Driver taps Start": the first stop is reached now and the run goes On Trip.
  function startRun(runId, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const r = myRun(c, runId); if (r.error) return r.error;
    const run = r.run;
    if (run.status === 'On Trip') return fail('This run has already started.', 'form');
    if (run.status === 'Completed') return fail('This run is already done.', 'form');
    const at = atOf(opts);
    if (run.date !== at.date) return fail(`This run is on ${V().formatDayShort(run.date)}. Start it on that day.`, 'form');
    const busy = otherOnTrip(c, run.id);
    if (busy) return fail(`Finish ${busy.ref} first.`, 'form');
    if (RS().currentBreak(c.d.id)) return { ...fail('End your break first.', 'form'), onBreak: true };
    const stops = runStops(run.id);
    if (!stops.length) return fail('This run has no stops. Call the office.', 'form');
    const first = stops[0];
    const loc = S().getLocationName(first.location_id);
    S().batch(() => {
      S().update('dailyTransportRunStops', first.id, { actual_time: at.time, status: 'Reached' });
      const patch = { status: 'On Trip', actual_start: at.time };
      if (stops.length === 1) { patch.status = 'Completed'; patch.actual_end = at.time; }
      S().update('dailyTransportRuns', run.id, patch);
      RS().vehicleTakenOut(run.vehicle_id, run.run_number, { at: at.stamp });
      LOG('Staff Runs', 'Progress', `${run.name}: ${loc} reached at ${at.time}, run started by the driver`, 'run', run.id, []);
    });
    return { ok: true, run: S().getById('dailyTransportRuns', run.id), stop: { ...first, name: loc }, time: at.time };
  }

  // Mirrors the admin's progress modal without updated_by_admin / admin_reason. Stops are reached in order.
  function reachStop(runId, stopId, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const r = myRun(c, runId); if (r.error) return r.error;
    const run = r.run;
    if (run.status === 'Completed') return fail('This run is already done.', 'form');
    if (run.status !== 'On Trip') return fail('Start the run first.', 'form');
    const stops = runStops(run.id);
    const next = stops.find(s => s.status !== 'Reached');
    if (!next) return fail('Every stop is already reached.', 'form');
    if (stopId && stopId !== next.id) return fail(`Reach ${S().getLocationName(next.location_id)} first. Stops go in order.`, 'form');
    const at = atOf(opts);
    const loc = S().getLocationName(next.location_id);
    const last = stops.filter(s => s.status !== 'Reached').length === 1;
    S().batch(() => {
      S().update('dailyTransportRunStops', next.id, { actual_time: at.time, status: 'Reached' });
      if (last) S().update('dailyTransportRuns', run.id, { status: 'Completed', actual_end: at.time, ...(run.actual_start ? {} : { actual_start: stops[0].actual_time || at.time }) });
      LOG('Staff Runs', 'Progress', `${run.name}: ${loc} reached at ${at.time}${last ? '; run completed' : ''}`, 'run', run.id, []);
    });
    return { ok: true, run: S().getById('dailyTransportRuns', run.id), stop: { ...next, name: loc }, time: at.time, completed: last };
  }

  // A dailyTransportRunDelays row in the seed DRD shape. The passengers still to be picked up or dropped are told, each with
  // their own stop and new time (event run_delay), but only passengers who have the app (staff have no login in v1.1); the admin inbox gets "Delay reported".
  function reportRunDelay(runId, input, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const r = myRun(c, runId); if (r.error) return r.error;
    const run = r.run;
    if (run.status === 'Completed') return fail('This run is already done.', 'form');
    const at = atOf(opts);
    if (run.date !== at.date) return fail(`This run is on ${V().formatDayShort(run.date)}. Report a delay on that day.`, 'form');
    const di = delayInput(input); if (di.error) return di.error;
    const stops = runStops(run.id);
    const next = stops.find(s => s.status !== 'Reached');
    if (!next) return fail('Every stop is already reached.', 'form');
    const lastReached = [...stops].reverse().find(s => s.status === 'Reached');
    const near = S().getLocationName((lastReached || next).location_id);
    const revisedAt = (stop) => hhmm(Math.max(tmin(stop.planned_time) + di.minutes, stop.id === next.id ? at.minutes : 0));
    const revised = revisedAt(next);
    const nextName = S().getLocationName(next.location_id);
    const description = di.reason === 'Other' ? `${di.note} (near ${near})` : `${di.reason} near ${near}${di.note ? '. ' + di.note : ''}`;
    const pax = S().peek('dailyTransportRunPassengers').filter(p => p.run_id === run.id && Number(p.dropoff_stop_seq) >= Number(next.sequence) && (S().getById('users', p.user_id) || {}).app_access !== false);
    const bySeq = {}; stops.forEach(s => { bySeq[Number(s.sequence)] = s; });
    let rec = null;
    S().batch(() => {
      rec = S().create('dailyTransportRunDelays', {
        run_id: run.id, stop_sequence: next.sequence, event_type: 'Delay', reason: di.reason === 'Other' ? di.note : di.reason, description,
        estimated_minutes: di.minutes, reported_by: c.name, reported_at: at.stamp, revised_arrival: revised, photo: null
      }, 'DRD');
      const title = `${shortRunName(run)} running ~${di.minutes} min late`;
      pax.forEach(p => {
        const waiting = Number(p.pickup_stop_seq) >= Number(next.sequence);
        const stop = bySeq[Number(waiting ? p.pickup_stop_seq : p.dropoff_stop_seq)];
        const where = stop ? S().getLocationName(stop.location_id) : '';
        const msg = stop
          ? (waiting ? `${di.text}. Pick-up at ${where} about ${revisedAt(stop)} (planned ${stop.planned_time}).` : `${di.text}. Arriving at ${where} about ${revisedAt(stop)} (planned ${stop.planned_time}).`)
          : `${di.text}.`;
        O().notifyEvent('run_delay', { user_id: p.user_id }, title, msg, { type: 'run', id: run.id });
      });
      global.NotificationService.notify('Delay reported', `${run.name} (${run.run_number}), driver ${c.name}: ${lcFirst(di.text)}, about ${di.minutes} min late. ${nextName} now about ${revised}.${pax.length ? ` ${pax.length} passenger${pax.length === 1 ? '' : 's'} told in the app.` : ''}`, 'run', run.id);
      LOG('Staff Runs', 'Delay', `${run.name} ${run.date}: driver reported a delay of about ${di.minutes} min (${di.text})`, 'run', run.id, []);
    });
    return { ok: true, delay: rec, told: pax.length, revised, stop: { ...next, name: nextName } };
  }

  // ---------------------------------------------------------------- Trip sheets (D04)
  function notifyRequester(job, eventKey, title, message) {
    if (RS()) { const sent = RS().notifyTripRequesters(job, eventKey, title, message, { type: 'job', id: job.id }); return sent.length ? sent[0] : null; }
    if (!job.vehicle_request_id) return null;
    const req = S().getById('vehicleRequests', job.vehicle_request_id);
    if (!req || !req.requester_id) return null;
    return O().notifyEvent(eventKey, { user_id: req.requester_id }, title, message, { type: 'job', id: job.id });
  }

  // Mirrors jobs.js "Driver taps Start".
  function startTrip(jobId, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const j = myJob(c, jobId); if (j.error) return j.error;
    const job = j.job;
    if (job.status === 'On Trip') return fail(`${tripNo(job)} has already started.`, 'form');
    if (job.status === 'Completed') return fail(`${tripNo(job)} is already done.`, 'form');
    const at = atOf(opts);
    if (job.date !== at.date) return fail(`${tripNo(job)} is on ${V().formatDayShort(job.date)}. Start it on that day.`, 'form');
    const busy = otherOnTrip(c, job.id);
    if (busy) return fail(`Finish ${busy.ref} first.`, 'form');
    if (RS().currentBreak(c.d.id)) return { ...fail('End your break first.', 'form'), onBreak: true };
    const open = tripPoints(job).filter(p => !p.done);
    if (open.length && open.every(p => p.on_hold)) return fail(`${[...new Set(open.map(p => p.department))].filter(Boolean).join(' and ') || 'The office'} is changing this trip. Wait for the office.`, 'form');
    const tno = tripNo(job);
    const veh = job.vehicle_id ? S().getById('vehicles', job.vehicle_id) : null;
    S().batch(() => {
      S().update('jobs', job.id, { status: 'On Trip', actual_start: `${at.date}T${at.time}` });
      tripLog(job.id, 'Driver tapped Start', at);
      if (RS()) RS().onTripStarted(job.id, { at: at.stamp });
      notifyRequester(job, 'trip_started', `${tno} has started`, `${c.name} is on the way${veh ? ` in ${veh.registration_number} (${veh.make} ${veh.model})` : ''}: ${S().getLocationName(job.start_location_id)} → ${S().getLocationName(job.end_location_id)}.`);
      LOG('Trip Sheet', 'Start', `${tno} started by the driver at ${at.time}`, 'job', job.id, []);
    });
    return { ok: true, job: S().getById('jobs', job.id), time: at.time };
  }

  function onTripJobFor(c, coll, pointId) {
    const p = S().getById(coll, pointId);
    if (!p) return { error: fail('This stop was not found.', 'form') };
    const j = myJob(c, p.job_id); if (j.error) return j;
    if (j.job.status === 'Completed') return { error: fail(`${tripNo(j.job)} is already done.`, 'form') };
    if (j.job.status !== 'On Trip') return { error: fail('Start the trip first.', 'form') };
    return { job: j.job, point: p };
  }

  // Mirrors the trip detail's on-behalf "Mark reached" (jobPickupPoints) without updated_by_admin. Log as seed JSL-0072.
  function reachPoint(pointId, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const r = onTripJobFor(c, 'jobPickupPoints', pointId); if (r.error) return r.error;
    if (r.point.reached_at || r.point.status === 'Reached') return { ok: true, already: true, point: r.point };
    const at = atOf(opts);
    const loc = S().getLocationName(r.point.location_id);
    S().batch(() => {
      S().update('jobPickupPoints', r.point.id, { reached_at: at.time, status: 'Reached' });
      tripLog(r.job.id, `Driver tapped Reached at ${loc}`, at);
      LOG('Trip Sheet', 'Progress', `${tripNo(r.job)}: driver reached ${loc} at ${at.time}`, 'job', r.job.id, []);
    });
    return { ok: true, point: S().getById('jobPickupPoints', r.point.id), name: loc, time: at.time };
  }

  const POD_PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#f1f5f9"/><text x="160" y="105" text-anchor="middle" font-family="Arial" font-size="14" fill="#64748b">Delivery note</text></svg>');
  const isPlaceholderPod = (pod) => !!(pod && String(pod.photo || '').startsWith('data:image/svg+xml'));

  function podInput(pod) {
    const photo = norm(pod && pod.photo);
    const by = norm(pod && (pod.receivedBy || pod.received_by));
    if (!photo && !by) return { error: fail('Add a photo of the delivery note or the name of the person who received the goods.', 'pod') };
    if (photo && !/^data:image\//.test(photo)) return { error: fail('This file is not a photo.', 'photo') };
    if (photo.length > 600000) return { error: fail('The photo is too large. Take it again.', 'photo') };
    if (by.length > 80) return { error: fail('Keep the name under 80 characters.', 'receivedBy') };
    return { photo, by, note: norm(pod && pod.note).slice(0, 200) };
  }

  // job.pod in the admin's POD shape ({photo, received_by, note, time}); no photo → the admin's placeholder picture.
  // New: task_id on the POD, and job.pods with every POD of the trip (a trip with two deliveries has two).
  function writePod(job, pi, at, taskId) {
    const pod = { photo: pi.photo || POD_PLACEHOLDER, received_by: pi.by, note: pi.note, time: at.stamp, task_id: taskId || null };
    const pods = [...(job.pods || (job.pod ? [job.pod] : [])), pod];
    S().update('jobs', job.id, { pod, pods });
    tripLog(job.id, `Driver added proof of delivery${pi.photo ? ' (photo)' : ''}${pi.by ? `, received by ${pi.by}` : ''}`, at);
    return pod;
  }

  function addPod(jobId, input, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const j = myJob(c, jobId); if (j.error) return j.error;
    if (!['On Trip', 'Completed'].includes(j.job.status)) return fail('Start the trip first.', 'form');
    const pi = podInput(input); if (pi.error) return pi.error;
    const at = atOf(opts);
    let pod = null;
    S().batch(() => {
      pod = writePod(j.job, pi, at, input && input.taskId);
      LOG('Trip Sheet', 'Update', `${tripNo(j.job)}: proof of delivery added by the driver`, 'job', j.job.id, []);
    });
    return { ok: true, pod };
  }

  // Why a stop cannot be worked on now: its requester cancelled it, or its department is changing it.
  function taskBlocked(t) {
    if (t.status === 'Cancelled') return fail(`${taskPoint(t).department || 'The requester'} cancelled this stop. Skip it.`, 'form');
    if (t.on_hold) return fail(`${taskPoint(t).department || 'The office'} is changing this stop. Wait for the office.`, 'form');
    return null;
  }

  // The driver taps Reached at a stop. input.gps: the tap answers the arrival prompt, so the GPS time is stored next to it (once).
  function reachTask(taskId, input, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const r = onTripJobFor(c, 'jobTasks', taskId); if (r.error) return r.error;
    const t = r.point;
    if (t.reached_at) return { ok: true, already: true, task: t };
    if (t.outcome || t.status === 'Completed') return fail('This stop is already done.', 'form');
    const blocked = taskBlocked(t); if (blocked) return blocked;
    const at = atOf(opts);
    const loc = S().getLocationName(t.location_id);
    S().batch(() => {
      if (input && input.gps) RS().recordGpsArrival(t.id, { at: at.stamp });
      S().update('jobTasks', t.id, { reached_at: at.time });
      tripLog(r.job.id, `Driver tapped Reached at ${loc}`, at);
      LOG('Trip Sheet', 'Progress', `${tripNo(r.job)}: driver reached ${loc} at ${at.time}`, 'job', r.job.id, []);
    });
    return { ok: true, task: S().getById('jobTasks', t.id), name: loc, time: at.time };
  }

  // Mirrors the on-behalf "Mark task done" without updated_by_admin. Tasks go in any order. A delivery task on a goods trip
  // needs a proof of delivery first (input.pod), unless the trip already has one for this task.
  function completeTask(taskId, input, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const r = onTripJobFor(c, 'jobTasks', taskId); if (r.error) return r.error;
    const t = r.point;
    if (t.completed_at || t.status === 'Completed') return { ok: true, already: true, task: t };
    const blocked = taskBlocked(t); if (blocked) return blocked;
    const outcome = (input && input.outcome) || 'done';
    const cat = S().getById('tripTypes', r.job.trip_type_id);
    const isGoods = (r.job.vehicle_class || (cat && cat.classification)) === 'Goods';
    const hasPod = (r.job.pods || []).some(p => p.task_id === t.id);
    let pi = null;
    if (input && input.pod) { pi = podInput(input.pod); if (pi.error) return pi.error; }
    else if (isGoods && isDeliveryTask(t) && !hasPod && outcome !== 'not_done') return { ...fail('Add a photo of the delivery note or the name of the person who received the goods.', 'pod'), needsPod: true };
    if (input && input.outcome) {
      if (!RS().OUTCOMES[outcome]) return fail('Choose Done, Partly done or Not done.', 'outcome');
      if (outcome !== 'done' && norm(input.remark).length < 3) return fail('Say what was not done, for example "9 of 10 items; the cutter is out of stock".', 'remark');
    }
    const at = atOf(opts);
    const loc = S().getLocationName(t.location_id);
    const label = t.description || t.instructions || 'Task';
    S().batch(() => {
      if (pi) writePod(S().getById('jobs', r.job.id), pi, at, t.id);
      S().update('jobTasks', t.id, { reached_at: t.reached_at || at.time, completed_at: at.time, status: 'Completed' });
      if (RS()) RS().applyTaskOutcome(t.id, { outcome, remark: input && input.remark, photo: input && input.photo }, at, c.name);
      tripLog(r.job.id, `Driver tapped Job Done: ${label} at ${loc}${outcome !== 'done' ? ` (${RS().OUTCOMES[outcome].toLowerCase()}: ${norm(input.remark)})` : ''}`, at);
      LOG('Trip Sheet', 'Progress', `${tripNo(r.job)}: driver finished "${label}" at ${loc} at ${at.time}`, 'job', r.job.id, []);
    });
    return { ok: true, task: S().getById('jobTasks', t.id), name: loc, label, time: at.time };
  }

  // Waiting at the destination / Returning to <place> (the trip's destination_action). New job fields: driver_phase, driver_phase_at.
  function setDestinationPhase(jobId, phase, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const j = myJob(c, jobId); if (j.error) return j.error;
    const job = j.job;
    if (job.status !== 'On Trip') return fail(job.status === 'Completed' ? `${tripNo(job)} is already done.` : 'Start the trip first.', 'form');
    const allowed = job.destination_action === 'Wait at Destination' ? 'Waiting' : job.destination_action === 'Return to Base' ? 'Returning' : null;
    if (!allowed || phase !== allowed) return fail('This trip ends at the destination.', 'form');
    if (tripPoints(job).some(p => !p.done)) return fail('Finish the stops and jobs first.', 'form');
    const at = atOf(opts);
    const place = phase === 'Waiting' ? S().getLocationName(job.end_location_id) : S().getLocationName(job.return_location_id || job.start_location_id);
    S().batch(() => {
      S().update('jobs', job.id, { driver_phase: phase, driver_phase_at: at.stamp });
      tripLog(job.id, phase === 'Waiting' ? `Driver tapped Waiting at destination (${place})` : `Driver tapped Returning to ${place}`, at);
      LOG('Trip Sheet', 'Progress', `${tripNo(job)}: driver ${phase === 'Waiting' ? 'waiting at' : 'returning to'} ${place} from ${at.time}`, 'job', job.id, []);
    });
    return { ok: true, job: S().getById('jobs', job.id), place, time: at.time };
  }

  // Goods trips need a proof of delivery before Finish, unless nothing was done at any stop.
  function finishNeedsPod(job, results, outcome) {
    if (outcome === 'not_done') return false;
    const cat = S().getById('tripTypes', job.trip_type_id);
    if ((job.vehicle_class || (cat && cat.classification)) !== 'Goods' || job.pod) return false;
    const tasks = tripPoints(job).filter(p => p.kind === 'task' && !p.cancelled && !p.on_hold);
    return !tasks.length || tasks.some(t => (t.outcome ? t.outcome !== 'not_done' : (t.done || !(results && results[t.id]))));
  }

  // Mirrors jobs.js "Driver taps Job Done" for the trip: Completed + actual_end, log as seed JSL-0060.
  // input: { pod, outcome, remark (the trip's end point), results: { taskId: reason } }. A stop without a result needs a
  // reason and is closed as Not done; a pick-up the driver did not tap stays as it is.
  function finishTrip(jobId, input, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const j = myJob(c, jobId); if (j.error) return j.error;
    const job = j.job;
    if (job.status === 'Completed') return fail(`${tripNo(job)} is already done.`, 'form');
    if (job.status !== 'On Trip') return fail('Start the trip first.', 'form');
    const results = {};
    Object.entries((input && input.results) || {}).forEach(([id, why]) => { results[id] = norm(why); });
    const open = tripPoints(job).filter(p => p.kind === 'task' && !p.done && !p.on_hold);
    const silent = open.find(t => (results[t.id] || '').length < 3);
    if (silent) return { ...fail(`Say why ${silent.name} was not done.`, `why_${silent.id}`), open: open.map(t => t.id) };
    if (input && input.outcome && input.outcome !== 'done' && norm(input.remark).length < 3) return fail('Say what was not done, and why.', 'remark');
    let pi = null;
    if (input && input.pod) { pi = podInput(input.pod); if (pi.error) return pi.error; }
    else if (finishNeedsPod(job, results, input && input.outcome)) return { ...fail('Add a photo of the delivery note or the name of the person who received the goods.', 'pod'), needsPod: true };
    const at = atOf(opts);
    const tno = tripNo(job);
    const left = tripPoints(job).filter(p => !p.done);
    S().batch(() => {
      if (pi) writePod(job, pi, at, null);
      S().update('jobs', job.id, { status: 'Completed', actual_end: `${at.date}T${at.time}` });
      tripLog(job.id, 'Driver tapped Job Done; trip completed', at);
      // v1.1: the trip's end point gets the outcome given at Finish (default Done); request stops never tapped are Not done.
      if (RS()) RS().onTripFinished(job.id, { outcome: input && input.outcome, remark: input && input.remark, results }, { at: at.stamp });
      notifyRequester(job, 'trip_completed', `${tno} completed`, `${tno} is completed at ${at.time}: ${S().getLocationName(job.end_location_id)}. ${dot(`Driver ${c.name}`)}`);
      LOG('Trip Sheet', 'Complete', `${tno} completed by the driver at ${at.time}${left.length ? ` (${left.length} stop(s) not tapped)` : ''}`, 'job', job.id, []);
    });
    return { ok: true, job: S().getById('jobs', job.id), time: at.time, notTapped: left.length };
  }

  // A jobDelays row in the seed JDL shape + job.revised_end; the admin inbox and the requester (if from a request) are told.
  function reportTripDelay(jobId, input, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const j = myJob(c, jobId); if (j.error) return j.error;
    const job = j.job;
    if (job.status === 'Completed') return fail(`${tripNo(job)} is already done.`, 'form');
    const at = atOf(opts);
    if (job.date !== at.date) return fail(`${tripNo(job)} is on ${V().formatDayShort(job.date)}. Report a delay on that day.`, 'form');
    const di = delayInput(input); if (di.error) return di.error;
    const base = job.revised_end || job.expected_end;
    const endMin = tmin(base.slice(11, 16)) + di.minutes;
    const newEnd = `${endMin >= 1440 ? V().addDaysToDate(base.slice(0, 10), 1) : base.slice(0, 10)}T${hhmm(endMin)}`;
    const tno = tripNo(job);
    const catName = S().getTripTypeName(job.trip_type_id);
    let rec = null;
    S().batch(() => {
      rec = S().create('jobDelays', { job_id: job.id, reported_at: at.stamp, reason: di.text, estimated_minutes: di.minutes, reported_by: c.name, revised_end: hhmm(endMin), photo: null }, 'JDL');
      S().update('jobs', job.id, { revised_end: newEnd });
      tripLog(job.id, `Driver reported delay: ${lcFirst(di.text)}, about ${di.minutes} min (new end ${hhmm(endMin)})`, at);
      global.NotificationService.notify('Delay reported', `${tno} ${catName}, driver ${c.name}: ${lcFirst(di.text)}. About ${di.minutes} min late; new end time ${hhmm(endMin)}.`, 'job', job.id);
      notifyRequester(job, 'trip_delay', `${tno} running ~${di.minutes} min late`, `${di.text}. New end time about ${hhmm(endMin)}. ${dot(`Driver ${c.name}`)}`);
      LOG('Trip Sheet', 'Delay', `${tno}: driver reported a delay of about ${di.minutes} min (${di.text}); new end ${hhmm(endMin)}`, 'job', job.id, []);
    });
    return { ok: true, delay: rec, revisedEnd: hhmm(endMin), toldRequester: !!job.vehicle_request_id };
  }

  // Drivers can't decline (proposal "Declining trips"): a flag tells the office, the duty stays assigned. New field driver_flag.
  // Admin inbox (severity critical, a new field) + every active production manager (event driver_flag).
  function flagProblem(kind, id, reason, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const why = noDot(norm(reason));
    if (why.length < 3) return fail('Say what the problem is.', 'reason');
    if (why.length > 200) return fail('Keep it under 200 characters.', 'reason');
    const at = atOf(opts);
    let rec = null; let ref = ''; let title = ''; let when = ''; let relType = ''; let relId = '';
    if (kind === 'run') {
      const r = myRun(c, id); if (r.error) return r.error;
      if (r.run.status === 'Completed') return fail('This run is already done.', 'form');
      rec = r.run; ref = r.run.run_number; title = r.run.name; when = `${V().formatDayShort(r.run.date)} ${r.run.planned_start}`; relType = 'run'; relId = r.run.id;
    } else {
      const j = myJob(c, id); if (j.error) return j.error;
      if (j.job.status === 'Completed') return fail(`${tripNo(j.job)} is already done.`, 'form');
      rec = j.job; ref = tripNo(j.job); title = S().getTripTypeName(j.job.trip_type_id); when = `${V().formatDayShort(j.job.date)} ${(j.job.planned_start || '').slice(11, 16)}`; relType = 'job'; relId = j.job.id;
    }
    const word = kind === 'run' ? 'run' : 'trip';
    const flag = { reason: why, at: at.stamp, by: c.name };
    S().batch(() => {
      S().update(kind === 'run' ? 'dailyTransportRuns' : 'jobs', rec.id, { driver_flag: flag });
      if (kind !== 'run') tripLog(rec.id, `Driver flagged a problem: ${why}`, at);
      const n = global.NotificationService.notify('Driver flagged a problem', `${c.name} on ${ref} (${title}, ${when}): ${why}. The ${word} stays assigned to ${c.name}; reassign it if needed.`, relType, relId);
      if (n) S().update('notifications', n.id, { severity: 'critical' });
      S().peek('users').filter(u => u.status === 'Active' && u.role === 'Production Manager').map(u => u.id)
        .forEach(pm => O().notifyEvent('driver_flag', { user_id: pm }, `${c.name} flagged ${ref}`, `${why}. ${title}, ${when}. It stays assigned until the office reassigns it.`, { type: relType, id: relId }));
      LOG(kind === 'run' ? 'Staff Runs' : 'Trip Sheet', 'Flag', `${ref}: driver ${c.name} flagged a problem: ${why}`, relType, relId, []);
    });
    return { ok: true, flag };
  }

// ================================================================== S04 Driver II: vehicle, issues, odometer, on-call, trip sheet, hours
  // "DXB 10002 HiAce": what a driver reads on the plate and the badge.
  function plateLabel(vehicleId) { const v = S().getById('vehicles', vehicleId); return v ? `${v.registration_number} ${v.model}` : '—'; }
  // Record shapes mirror the seed and the admin's own writes: vehicleOdometerLogs as seed ODO-002 (one record per driver,
  // vehicle and date), vehicleIssues as seed ISS-002 and pages/vehicle-issues/vehicle-issues.js (the admin's report form).
  // On-call availability is new: driverAvailabilityLogs (a collection StorageService already keeps, empty in the seed).
  const ISSUE_TYPES = ['Service Required', 'Damage', 'Breakdown', 'Other'];
  const SEVERITIES = ['Minor', 'Major'];
  const MOTORABILITIES = ['Motorable', 'Not Motorable'];
  const ODO_WARN_KM = 600;
  const fmtKm = (n) => `${Number(n || 0).toLocaleString('en-GB')} km`;
  const vehLabel = (v) => (v ? `${v.registration_number} (${v.make} ${v.model})` : '');

  // ---------------------------------------------------------------- Vehicles (D09)
  // The driver's vehicles: those of today's runs and trips (in time order) and today's on-call slot, then the rest of
  // driverProfiles.assigned_vehicle_ids.
  function myVehicles(userId) {
    const d = myDriver(userId);
    if (!d) return { today: [], others: [], current: null };
    const ref = S().getRefDate();
    const today = [];
    const add = (id) => { if (id && !today.includes(id) && S().getById('vehicles', id)) today.push(id); };
    const duties = O().getDriverDuties(d.id, ref).filter(x => x.status !== 'Cancelled');
    duties.forEach(x => add(x.vehicle_id));
    onCallSlots(userId).forEach(sl => add(sl.roster.vehicle_id));
    const others = (d.assigned_vehicle_ids || []).filter(id => !today.includes(id) && S().getById('vehicles', id));
    // The one to show first: the vehicle on the road now, else the next open duty's, else the first of the day.
    const now = S().getNowMinutes();
    const cur = duties.find(x => x.status === 'On Trip') || duties.find(x => ACTIVE(x.status) && x.end > now) || null;
    const current = cur && today.includes(cur.vehicle_id) ? cur.vehicle_id : (today[0] || others[0] || null);
    return { today, others, current };
  }

  // Readings on a vehicle: a new start can't be lower than the highest reading known for it (the logs and the vehicle record).
  function lastReading(vehicleId) {
    const v = S().getById('vehicles', vehicleId);
    let km = v ? Number(v.current_odometer) || 0 : 0;
    S().peek('vehicleOdometerLogs').filter(o => o.vehicle_id === vehicleId).forEach(o => {
      [o.start_km, o.end_km].forEach(n => { if (n !== null && n !== undefined && Number(n) > km) km = Number(n); });
    });
    return km;
  }

  function myOdoLog(driverId, vehicleId, date) {
    return S().peek('vehicleOdometerLogs').find(o => o.driver_id === driverId && o.vehicle_id === vehicleId && o.date === date) || null;
  }

  // needsStart: no reading by this driver on this vehicle today; needsEnd: started, no end yet.
  function odometerState(vehicleId, userId) {
    const d = myDriver(userId);
    const ref = S().getRefDate();
    const log = d ? myOdoLog(d.id, vehicleId, ref) : null;
    return { log: log ? { ...log } : null, lastKm: lastReading(vehicleId), needsStart: !!d && !log, needsEnd: !!(log && (log.end_km === null || log.end_km === undefined)), date: ref };
  }

  // Before the first Start of the day on a vehicle (bible S04 D11): the run or trip's vehicle and whether a start reading is due.
  function startReadingFor(kind, id) {
    const d = myDriver();
    if (!d) return null;
    const rec = kind === 'run' ? findRun(id) : S().getById('jobs', id);
    if (!rec || !rec.vehicle_id) return null;
    const v = S().getById('vehicles', rec.vehicle_id);
    if (!v) return null;
    const st = odometerState(v.id);
    return st.needsStart ? { vehicle: v, lastKm: st.lastKm } : null;
  }

  function serviceInfo(v) {
    const st = S().peekSettings();
    const ref = S().getRefDate();
    const kmLeft = v.next_service_km ? v.next_service_km - (v.current_odometer || 0) : null;
    const daysLeft = v.next_service_date ? S().daysBetween(ref, v.next_service_date) : null;
    const dueKm = kmLeft !== null && kmLeft <= (st.service_due_km || 500);
    const dueDate = daysLeft !== null && daysLeft <= (st.service_due_days || 14);
    const overdue = (kmLeft !== null && kmLeft < 0) || (daysLeft !== null && daysLeft < 0);
    const workshop = S().peek('vehicleServices').filter(x => x.vehicle_id === v.id && x.status !== 'Completed').sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
    const maintenance = v.status === 'Under Maintenance';
    return { nextKm: v.next_service_km || null, nextDate: v.next_service_date || null, kmLeft, daysLeft, due: !maintenance && (dueKm || dueDate), overdue: !maintenance && overdue, maintenance, until: v.maintenance_until || (workshop && workshop.expected_back) || null, reason: v.other_reason || (workshop && workshop.description) || '', workshop };
  }

  function vehicleView(vehicleId, userId) {
    const v = S().getById('vehicles', vehicleId);
    if (!v) return null;
    const d = myDriver(userId);
    const ref = S().getRefDate();
    const mot = S().getVehicleMotorability(v.id);
    const elig = S().getVehicleEligibility(v.id, ref);
    const docs = S().peek('vehicleDocuments').filter(x => x.owner_type === 'Vehicle' && x.owner_id === v.id && x.is_current)
      .map(x => ({ ...x, info: S().getDocumentExpiryInfo(x) })).sort((a, b) => String(a.expiry_date || '9').localeCompare(String(b.expiry_date || '9')));
    const issues = S().peek('vehicleIssues').filter(i => i.vehicle_id === v.id && i.status !== 'Closed')
      .sort(newestFirst('reported_at')).map(i => ({ ...i }));
    const repaired = S().peek('vehicleIssues').filter(i => i.vehicle_id === v.id && i.status === 'Closed' && i.resolution && S().daysBetween(String(i.resolution.resolved_at || i.reported_at).slice(0, 10), ref) <= 30)
      .sort((a, b) => String(b.resolution.resolved_at).localeCompare(String(a.resolution.resolved_at))).map(i => ({ ...i }));
    const duties = d ? O().getDriverDuties(d.id, ref).filter(x => x.vehicle_id === v.id && x.status !== 'Cancelled' && x.date === ref).map(x => ({ kind: x.kind, id: x.id, ref: x.ref, title: x.kind === 'run' ? shortRunName(x.run) : x.title, start: hhmm(x.start), status: x.status })) : [];
    const oncall = onCallSlots(userId).filter(sl => sl.roster.vehicle_id === v.id);
    const capacity = v.vehicle_class === 'Goods'
      ? [v.load_capacity_kg ? `${Number(v.load_capacity_kg).toLocaleString('en-GB')} kg load` : '', v.passenger_capacity ? `${v.passenger_capacity} seats` : ''].filter(Boolean).join(' · ')
      : `${v.passenger_capacity || 0} seats`;
    return { vehicle: v, capacity, motorable: mot.motorable, blocking: mot.blockingIssues, eligible: elig.eligible, reasons: elig.reasons, docs, issues, repaired, custody: RS().custodyOf(v.id), service: serviceInfo(v), odometer: odometerState(v.id, userId), duties, oncall, mine: !!(d && ((d.assigned_vehicle_ids || []).includes(v.id) || duties.length || oncall.length)) };
  }

  // The driver's licence, for the Vehicle tab's documents (same expiry rule as the vehicle documents).
  function licenceInfo(userId) {
    const d = myDriver(userId);
    if (!d || !d.licence_expiry_date) return null;
    const info = S().getDocumentExpiryInfo({ expiry_date: d.licence_expiry_date, document_type: 'Driving Licence', owner_type: 'Driver' });
    return { number: d.licence_number, categories: d.licence_categories || [], expiry_date: d.licence_expiry_date, info };
  }

  // ---------------------------------------------------------------- Odometer (D11)
  // input: {km, photo, confirmHigh}. Start: one record per driver, vehicle and date (seed ODO shape), at least the last reading.
  // End: at least the start; more than 600 km in a day needs confirmHigh. The vehicle's current_odometer follows (as the admin's form).
  function logOdometer(vehicleId, which, input, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const v = S().getById('vehicles', vehicleId);
    if (!v) return fail('This vehicle was not found.', 'form');
    const at = atOf(opts);
    const raw = String(input && input.km !== undefined && input.km !== null ? input.km : '').replace(/[\s,]/g, '');
    if (!raw) return fail('Enter the reading in km.', 'km');
    if (!/^\d{1,7}$/.test(raw)) return fail('Enter the reading as a whole number of km.', 'km');
    const km = Number(raw);
    const photo = norm(input && input.photo);
    if (photo && !/^data:image\//.test(photo) && !/^https?:/.test(photo)) return fail('This file is not a photo.', 'photo');
    if (photo.length > 600000) return fail('The photo is too large. Take it again.', 'photo');
    const log = myOdoLog(c.d.id, v.id, at.date);
    let rec = null;
    if (which === 'start') {
      if (log) return fail(`You already entered the start reading for ${v.registration_number} today: ${fmtKm(log.start_km)} at ${log.start_time || '—'}.`, 'km');
      const min = lastReading(v.id);
      if (km < min) return fail(`The last reading on ${v.registration_number} was ${fmtKm(min)}. Enter that or more.`, 'km');
      if (km - min > ODO_WARN_KM && !(input && input.confirmHigh)) return { ...fail(`That is ${fmtKm(km - min)} more than the last reading (${fmtKm(min)}). Check the number.`, 'km'), warn: true };
      S().batch(() => {
        rec = S().create('vehicleOdometerLogs', { vehicle_id: v.id, driver_id: c.d.id, date: at.date, start_km: km, start_time: at.time, end_km: null, end_time: null, photo: photo || null, notes: '' }, 'ODO');
        if (km > (v.current_odometer || 0)) S().update('vehicles', v.id, { current_odometer: km });
        LOG('Vehicles', 'Odometer', `${v.registration_number}: start reading ${km} km entered by the driver ${c.name}`, 'vehicle', v.id, []);
      });
      return { ok: true, log: rec, km, time: at.time };
    }
    if (which !== 'end') return fail('Choose start or end.', 'form');
    if (!log) return fail(`Enter the start reading for ${v.registration_number} first.`, 'km');
    if (log.end_km !== null && log.end_km !== undefined) return fail(`You already entered the end reading for ${v.registration_number} today: ${fmtKm(log.end_km)}.`, 'km');
    if (km < Number(log.start_km)) return fail(`The end reading can't be lower than the start (${fmtKm(log.start_km)}).`, 'km');
    const dist = km - Number(log.start_km);
    const tonight = (input && input.tonight) || {};
    if (!['base', 'accommodation', 'other'].includes(tonight.place)) return fail(`Where is ${v.registration_number} tonight?`, 'tonight');
    if (tonight.place === 'other' && !locOf(tonight.location_id)) return fail('Choose the place.', 'tonight_location');
    if (dist > ODO_WARN_KM && !(input && input.confirmHigh)) return { ...fail(`That is ${fmtKm(dist)} in one day. Check the number.`, 'km'), warn: true };
    S().batch(() => {
      const patch = { end_km: km, end_time: at.time };
      if (photo) patch.end_photo = photo;
      rec = S().update('vehicleOdometerLogs', log.id, patch);
      RS().setOvernightCustody(v.id, c.d.id, tonight, null, { at: at.stamp });
      if (km > (S().getById('vehicles', v.id).current_odometer || 0)) S().update('vehicles', v.id, { current_odometer: km });
      LOG('Vehicles', 'Odometer', `${v.registration_number}: end reading ${km} km entered by the driver ${c.name} (${dist} km today)`, 'vehicle', v.id, []);
    });
    return { ok: true, log: rec, km, distance: dist, time: at.time };
  }

  // ---------------------------------------------------------------- Report an issue (D10)
  // The admin's report form, from the phone: same fields and wording, reported_by = the driver (or the user for a PM).
  // New field photo_urls (the photos; `photos` keeps file names, as the seed and the admin's detail page show them).
  // Checks a report without writing (the form shows errors before the confirm sheet). Returns the clean values.
  function validateIssue(vehicleId, form) {
    const u = me();
    if (!u || u.status !== 'Active') return fail('Log in again.', 'form');
    if (!can('report_issues', u.id)) return fail('Reporting vehicle issues is switched off for your role. Ask your administrator.', 'form');
    const v = S().getById('vehicles', vehicleId);
    if (!v) return fail('Choose the vehicle.', 'vehicle');
    const f = form || {};
    const type = norm(f.issue_type);
    const other = norm(f.other_type_desc);
    const title = noDot(norm(f.title));
    const desc = norm(f.description);
    const sev = norm(f.severity);
    const mot = norm(f.motorability);
    if (!ISSUE_TYPES.includes(type)) return fail('Choose what kind of problem it is.', 'issue_type');
    if (type === 'Other' && other.length < 3) return fail('Say what kind of problem it is.', 'other_type_desc');
    if (title.length < 3) return fail('Say what is wrong, in a few words.', 'title');
    if (title.length > 80) return fail('Keep it under 80 characters.', 'title');
    if (desc.length > 300) return fail('Keep it under 300 characters.', 'description');
    if (!MOTORABILITIES.includes(mot)) return fail('Can the vehicle be driven? Choose one.', 'motorability');
    if (!SEVERITIES.includes(sev)) return fail('Choose how serious it is.', 'severity');
    const odoRaw = String(f.odometer_km === undefined || f.odometer_km === null ? '' : f.odometer_km).replace(/[\s,]/g, '');
    if (odoRaw && !/^\d{1,7}$/.test(odoRaw)) return fail('Enter the reading as a whole number of km.', 'odometer_km');
    const photos = (Array.isArray(f.photos) ? f.photos : []).map(norm).filter(Boolean);
    if (photos.length > 3) return fail('Add up to 3 photos.', 'photos');
    if (photos.some(p => !/^data:image\//.test(p) && !/^https?:/.test(p))) return fail('This file is not a photo.', 'photos');
    if (photos.some(p => p.length > 600000)) return fail('A photo is too large. Take it again.', 'photos');
    return { ok: true, u, v, type, other, title, desc, sev, mot, odoRaw, photos };
  }

  function reportIssue(vehicleId, form, opts) {
    const vi = validateIssue(vehicleId, form);
    if (!vi.ok) return vi;
    const { u, v, type, other, title, desc, sev, mot, odoRaw, photos } = vi;
    const at = atOf(opts);
    const d = myDriver(u.id);
    const name = d ? S().getDriverName(d.id) : nameOf(u);
    // The duty on the road with this vehicle, if any (the seed's related_type is 'Run' / 'Trip').
    const onRoad = d ? O().getDriverDuties(d.id, at.date).find(x => x.vehicle_id === v.id && x.status === 'On Trip') : null;
    const issNum = S().nextId('vehicleIssues', 'ISS');
    const vehLbl = S().getVehicleFullLabel(v.id);
    let rec = null;
    S().batch(() => {
      rec = S().create('vehicleIssues', {
        issue_number: issNum, vehicle_id: v.id, issue_type: type, other_type_desc: type === 'Other' ? other : '', title, description: desc || title,
        severity: sev, motorability: mot, reported_by_id: d ? d.id : u.id, reported_by_name: name, reported_at: at.stamp,
        odometer_km: odoRaw ? Number(odoRaw) : null, photos: photos.map((p, i) => `${issNum}-photo-${i + 1}.jpg`),
        related_type: onRoad ? (onRoad.kind === 'run' ? 'Run' : 'Trip') : null, related_id: onRoad ? onRoad.id : null,
        status: 'Open', corrective_notes: [], assessment_history: [], resolution: null, photo_urls: photos
      }, 'ISS');
      const urgent = mot === 'Not Motorable';
      const n = global.NotificationService.notify(urgent ? 'Urgent: Vehicle Not Motorable' : 'Vehicle Issue Reported',
        `${issNum} reported on ${vehLbl} (${sev}, ${mot}): ${title}. Reported from the app by ${name}${urgent ? '. Plan a replacement for its runs and trips' : ''}.`, 'vehicleIssue', rec.id);
      if (n && urgent) S().update('notifications', n.id, { severity: 'critical' });
      S().peek('users').filter(x => x.status === 'Active' && x.role === 'Production Manager' && x.id !== u.id).map(x => x.id)
        .forEach(pm => O().notifyEvent('issue_reported', { user_id: pm }, urgent ? `${v.registration_number} cannot be driven` : `Issue on ${v.registration_number}`,
          `${issNum}: ${title} (${sev}, ${mot}). Reported by ${noDot(name)}.`, { type: 'vehicleIssue', id: rec.id }));
      LOG('Vehicle Issues', 'Create', `Reported ${issNum} on ${vehLbl} (${sev}, ${mot})`, 'vehicleIssue', rec.id, []);
    });
    return { ok: true, issue: rec, urgent: mot === 'Not Motorable' };
  }

  // ---------------------------------------------------------------- On-call availability (D12)
  // The driver's on-call slots that are not over: today's day and night slots, and last night's slot while it runs.
  function onCallSlots(userId) {
    const d = myDriver(userId);
    if (!d) return [];
    const ref = S().getRefDate();
    const prev = V().addDaysToDate(ref, -1);
    const now = S().getNowMinutes();
    const logs = S().peek('driverAvailabilityLogs');
    return S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.status === 'Active' && (o.date === ref || o.date === prev)).map(o => {
      const w = O().shiftWindow(o.shift);
      if (!w) return null;
      const off = o.date === prev ? -1440 : 0;
      const start = w.start + off; const end = w.end + off;
      if (end <= now) return null;
      const last = logs.filter(l => l.roster_id === o.id).sort((a, b) => String(b.at).localeCompare(String(a.at)) || (b._created_seq || 0) - (a._created_seq || 0))[0] || null;
      const active = start <= now;
      const label = active ? 'On call now' : (o.shift === 'Night' ? 'On call tonight' : 'On call today');
      return { roster: { ...o }, start, end, active, label, window: `${hhmm(w.start)}–${hhmm(w.end % 1440)}`, available: last ? last.available !== false : true, log: last ? { ...last } : null, vehicle: o.vehicle_id ? S().getById('vehicles', o.vehicle_id) : null };
    }).filter(Boolean).sort((a, b) => a.start - b.start);
  }

  function setOnCallAvailability(rosterId, available, reason, opts) {
    const c = driverCtx(); if (c.error) return c.error;
    const o = S().getById('emergencyOnCallRosters', rosterId);
    if (!o || o.driver_id !== c.d.id || o.status !== 'Active') return fail('This on-call slot is not yours.', 'form');
    const slot = onCallSlots(c.u.id).find(sl => sl.roster.id === o.id);
    if (!slot) return fail('This on-call slot is already over.', 'form');
    const why = noDot(norm(reason));
    const avail = available !== false;
    if (!avail && why.length < 3) return fail('Say why you are not available.', 'reason');
    if (why.length > 200) return fail('Keep it under 200 characters.', 'reason');
    if (slot.available === avail) return { ok: true, already: true, available: avail };
    const at = atOf(opts);
    const when = `${o.shift.toLowerCase()} on-call ${V().formatDayShort(o.date)} ${slot.window}`;
    const veh = slot.vehicle ? ` with ${plateLabel(slot.vehicle.id)}` : '';
    let rec = null;
    S().batch(() => {
      rec = S().create('driverAvailabilityLogs', { driver_id: c.d.id, roster_id: o.id, date: o.date, shift: o.shift, available: avail, reason: avail ? (why || '') : why, at: at.stamp, created_by: `${c.name} (app)` }, 'DAV');
      if (!avail) {
        const n = global.NotificationService.notify('On-call driver not available', `${c.name} is not available for the ${when}${veh}: ${why}. Find another on-call driver.`, 'onCall', o.id);
        if (n) S().update('notifications', n.id, { severity: 'critical' });
      } else {
        global.NotificationService.notify('On-call driver available again', `${c.name} is available again for the ${when}${veh}.`, 'onCall', o.id);
      }
      S().peek('users').filter(x => x.status === 'Active' && x.role === 'Production Manager').map(x => x.id)
        .forEach(pm => O().notifyEvent(avail ? 'oncall_available' : 'oncall_unavailable', { user_id: pm },
          avail ? `${c.name} is on call again` : `${c.name} can't take the ${o.shift.toLowerCase()} on-call`,
          avail ? `${dot(`Available again for the ${when}${veh}`)}` : `${why}. ${dot(`${o.shift} on-call ${V().formatDayShort(o.date)} ${slot.window}${veh}`)} The office finds another driver.`, { type: 'onCall', id: o.id }));
      LOG('On-call', 'Update', `${o.shift} on-call ${o.date}: ${c.name} ${avail ? 'available again' : `not available (${why})`}, from the app`, 'onCall', o.id, []);
    });
    return { ok: true, log: rec, available: avail };
  }

  // ---------------------------------------------------------------- Daily trip sheet (D13)
  // The admin's printable sheet (pages/drivers/drivers.js "trip-sheet"): runs and trips of the day with time, vehicle, route and
  // tasks, actual times and remarks; on-call rows; odometer readings; driving / production / overtime hours.
  function driverSheet(date, userId) {
    const d = myDriver(userId);
    if (!d) return null;
    const drv = S().getDriverWithUser(d.id);
    const duties = O().getDriverDuties(d.id, date).filter(x => x.status !== 'Cancelled' && x.date === date);
    const odo = S().peek('vehicleOdometerLogs').filter(o => o.date === date && (o.driver_id === d.id || duties.some(x => x.vehicle_id === o.vehicle_id)))
      .map(o => ({ ...o, vehicle: plateLabel(o.vehicle_id), km: o.end_km !== null && o.end_km !== undefined ? o.end_km - o.start_km : null, mine: o.driver_id === d.id }));
    const oc = S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.date === date && o.status === 'Active')
      .map(o => ({ ...o, vehicle: S().getVehicleFullLabel(o.vehicle_id), unavailable: (() => { const l = S().peek('driverAvailabilityLogs').filter(x => x.roster_id === o.id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]; return l && l.available === false ? l : null; })() }));
    const rows = duties.map(x => {
      let route = ''; let stops = [];
      const remarks = [];
      if (x.kind === 'run') {
        const st = x.is_projected ? E().ttStops(x.timetable_id) : runStops(x.id);
        route = st.map(s => `${s.planned_time} ${S().getLocationName(s.location_id)}`).join(' → ');
        if (!x.is_projected) {
          const dl = S().peek('dailyTransportRunDelays').filter(q => q.run_id === x.id && String(q.reported_at || '').slice(0, 10) === date);
          dl.forEach(q => remarks.push(`Delay ~${q.estimated_minutes} min: ${q.reason}`));
          const late = st.filter(s => s.actual_time && tmin(s.actual_time) - tmin(s.planned_time) > 5).length;
          if (late) remarks.push(`${late} stop${late === 1 ? '' : 's'} late`);
        }
        if (x.run.driver_flag) remarks.push(`Flagged: ${x.run.driver_flag.reason}`);
      } else {
        const j = x.job;
        const pts = tripPoints(j);
        route = [S().getLocationName(j.start_location_id), ...pts.map(p => `${p.name}${p.description ? ' (' + p.description + ')' : ''}`), S().getLocationName(j.end_location_id)].join(' → ');
        stops = pts.filter(p => p.kind === 'task').map(p => ({ place: p.name, what: p.label, department: p.department, result: p.cancelled ? 'Cancelled' : p.on_hold ? 'On hold' : p.outcome_label, remark: p.outcome_remark || '', at: p.completed_at || '' }));
        if (j.priority === 'Emergency') remarks.push('Emergency');
        S().peek('jobDelays').filter(q => q.job_id === j.id).forEach(q => remarks.push(`Delay ~${q.estimated_minutes} min: ${q.reason}`));
        (j.pods || (j.pod ? [j.pod] : [])).forEach(pd => remarks.push(pd.received_by ? `POD: received by ${pd.received_by}` : 'POD: photo'));
        if (j.status === 'Completed') { const left = pts.filter(p => !p.done).length; if (left) remarks.push(`${left} stop${left === 1 ? '' : 's'} not tapped`); }
        if (j.driver_flag) remarks.push(`Flagged: ${j.driver_flag.reason}`);
      }
      return { kind: x.kind, id: x.id, ref: x.ref, title: x.kind === 'run' ? x.run.name : x.title, time: `${hhmm(x.start)}–${hhmm(((x.end % 1440) + 1440) % 1440)}`, start: x.start,
        vehicle: S().getVehicleFullLabel(x.vehicle_id), vehicleShort: plateLabel(x.vehicle_id), route, stops, status: x.status,
        actual: x.actual_start ? `${x.actual_start}–${x.actual_end || '…'}` : '', remarks };
    });
    const company = (S().peekSettings().company || {}).name || '';
    const breaks = RS().breaksOn(d.id, date).map(b => ({ ...b, from: String(b.started_at).slice(11, 16), to: b.ended_at ? String(b.ended_at).slice(11, 16) : '', place: S().getLocationName(b.location_id), vehicle: b.vehicle_id ? plateLabel(b.vehicle_id) : '' }));
    return { driver: drv, date, company, rows, breaks, oncall: oc, odometer: odo, summary: O().getDriverDaySummary(d.id, date), partTime: S().isPartTime(d), leave: S().hasDriverLeaveOnDate(d.id, date), weeklyOff: S().isDriverWeeklyOff(d.id, date) };
  }

  // ---------------------------------------------------------------- Breaks, custody and changes from the phone (D15–D17)
  // What the break sheets offer: the types from Settings, the vehicles (the one just used first) and the accommodation first.
  function breakOptions(userId) {
    const d = myDriver(userId);
    if (!d) return null;
    const ref = S().getRefDate();
    const last = RS().lastVehicleOf(d.id, ref);
    const today = O().getDriverDuties(d.id, ref).filter(x => x.date === ref && x.status !== 'Cancelled').map(x => x.vehicle_id);
    const ids = [...new Set([last, ...heldVehicles(d.id).map(c => c.vehicle_id), ...today, ...(d.assigned_vehicle_ids || [])].filter(Boolean))];
    const u = userById(d.user_id) || {};
    return { types: RS().breakTypes(), vehicles: ids.map(id => S().getById('vehicles', id)).filter(v => v && !['Retired', 'Inactive'].includes(v.status)),
      lastVehicle: last, home: u.accommodation_id ? S().getById('locations', u.accommodation_id) : null };
  }
  const asDriver = (fn) => { const c = driverCtx(); return c.error || fn(c, actorOfMe()); };
  const startBreak = (input, opts) => asDriver((c, a) => RS().startBreak(c.d.id, input, a, opts));
  const endBreak = (input, opts) => asDriver((c, a) => RS().endBreak(c.d.id, input, a, opts));
  const answerBringBack = (id, answer, reason, opts) => asDriver((c, a) => RS().answerBringBack(id, answer, reason, a, opts));
  const bringBackDone = (id, opts) => asDriver((c, a) => RS().bringBackDone(id, a, opts));
  const askChange = (jobId, input) => asDriver((c, a) => RS().askChange(jobId, input, a));

  // ---------------------------------------------------------------- My hours (D14)
  // Today and this week (Monday to today), from OpsService: driving, overtime (driving outside duty hours) and, for part-time
  // drivers, production hours = duty hours − driving (permanent drivers: free time in duty hours).
  function driverHours(userId) {
    const d = myDriver(userId);
    if (!d) return null;
    const ref = S().getRefDate();
    const dow = S().isoWeekday(ref);
    const monday = V().addDaysToDate(ref, 1 - dow);
    return { driver: S().getDriverWithUser(d.id), partTime: S().isPartTime(d), window: `${d.duty_start}–${d.duty_end}`, today: O().getDriverDaySummary(d.id, ref), week: O().getDriverRangeSummary(d.id, monday, ref), from: monday, to: ref };
  }

  // ================================================================== S05 Production manager
  const PM_DESTINATIONS = ['Complete at Destination', 'Wait at Destination', 'Return to Base'];
  const pmCan = perm => me()?.role === 'Production Manager' && can(perm);
  const pmActor = () => nameOf(global.AuthService.getCurrentAdmin());
  const pmWeight = items => (items || []).reduce((sum, item) => sum + (Number(item.weight_kg) || 0), 0);
  const tripRef = job => job.trip_number || job.job_number;

  // jobs.js uses an overnight window for the trip form. The request dialog requires an explicit later end date.
  function pmTripWindow(start, end, approval = false) {
    const date = (start || '').slice(0, 10);
    const s = tmin((start || '').slice(11, 16));
    const e = tmin((end || '').slice(11, 16));
    if (s === null || e === null) return { date, start: null, end: null };
    const endMin = e + S().daysBetween(date, end.slice(0, 10) || date) * 1440;
    return { date, start: s, end: !approval && endMin <= s ? endMin + 1440 : endMin };
  }

  function pmTripDates(form) {
    const { trip_date: date, start_time: start, end_time: end } = form;
    if (!date || !start || !end) return { start: '', end: '' };
    const endDate = end < start ? V().addDaysToDate(date, 1) : date;
    return { start: date + 'T' + start, end: endDate + 'T' + end };
  }

  function pmConflicts(vehicleId, driverId, start, end, excludeIds = []) {
    return O().findConflicts({ vehicleId, driverId, ...pmTripWindow(start, end), excludeIds }).map(c => ({
      ...c, ref: c.kind === 'run' ? `${c.title} (${c.window})` : c.ref
    }));
  }

  // Mirrors TripSheetHelpers.evaluateVehicleForTrip. Admin approvals show all vehicles, disabling unsuitable ones.
  function pmResources({ start, end, classification, passengers, weight, vehicleId, priority, mode = 'create', job }) {
    const excludeIds = job ? [job.id] : [];
    const emergency = mode === 'create' && priority === 'Emergency';
    const vehicles = S().peek('vehicles')
      .filter(v => mode !== 'create' || (v.vehicle_class || 'Passenger') === classification)
      .map(vehicle => {
        const reasons = [...S().getVehicleEligibility(vehicle.id).reasons];
        const vClass = vehicle.vehicle_class || 'Passenger';
        if (vClass !== classification) reasons.push(`Class mismatch (${vClass})`);
        if (classification === 'Passenger' && passengers > 0 && vehicle.passenger_capacity < passengers) {
          reasons.push(`Insufficient seating capacity (${vehicle.passenger_capacity} < ${passengers} pax)`);
        }
        if (classification === 'Goods' && weight > 0 && vehicle.load_capacity_kg && vehicle.load_capacity_kg < weight) {
          reasons.push(`Overloaded (${weight} kg > ${vehicle.load_capacity_kg} kg)`);
        }
        pmConflicts(vehicle.id, null, start, end, excludeIds).forEach(c => reasons.push(`Booked on ${c.ref}`));
        return { vehicle, reasons, selectable: !reasons.length || emergency || (mode === 'reassign' && job.vehicle_id === vehicle.id) };
      });
    // The admin Reassign dialog evaluates drivers against the trip's original vehicle throughout the dialog.
    const licenceVehicleId = mode === 'reassign' ? job.vehicle_id : vehicleId;
    const licence = S().getById('vehicles', licenceVehicleId)?.licence_category || null;
    const window = pmTripWindow(start, end, mode === 'approval');
    if (job?.date) window.date = job.date;
    const drivers = O().suggestDrivers({ ...window, licence, vehicleId: licenceVehicleId, excludeIds, emergency })
      .map(d => ({ ...d, selectable: d.ok || (emergency && d.reasons.every(r => /^Busy/.test(r))) || (mode === 'reassign' && job.driver_id === d.driver.id) }));
    const roster = emergency ? O().getOnCallAt(window.date, window.start || 0)[0] || null : null;
    return { vehicles, drivers, roster };
  }

  // The same list and order as the web inbox: Pending and Change requested, Emergency first.
  function pmOpenRequests() { return RS().inbox(); }

  function nextTripNumber() {
    const max = S().peek('jobs').reduce((n, j) => {
      const match = String(j.trip_number || '').match(/^TRP-(\d+)$/);
      return match ? Math.max(n, Number(match[1])) : n;
    }, 1000);
    return `TRP-${max + 1}`;
  }

  function pmTripOptions(form) {
    const category = S().getById('tripTypes', form.trip_type_id);
    const dates = pmTripDates(form);
    return pmResources({ ...dates, classification: category?.classification || 'Passenger', passengers: Number(form.passenger_count || 1),
      weight: pmWeight(form.goods_items), vehicleId: form.vehicle_id, priority: form.priority });
  }

  function pmReassignOptions(job) {
    return pmResources({ start: job.planned_start, end: job.expected_end, classification: job.vehicle_class || 'Passenger',
      passengers: job.passenger_count || 0, weight: job.total_weight_kg || 0, mode: 'reassign', job });
  }

  // One request, or several on one trip: goods on any of them asks for a goods vehicle.
  function pmApprovalOptions(requests, form) {
    const list = [].concat(requests || []);
    const classOf = r => S().getById('tripTypes', r.trip_type_id)?.classification || 'Passenger';
    const goods = list.some(r => classOf(r) === 'Goods');
    const passengers = goods ? 0 : (list.length === 1 ? Number(form.passengers || list[0].passengers || 1) : list.reduce((sum, r) => sum + (Number(r.passengers) || 0), 0) || 1);
    return pmResources({ ...form, classification: goods ? 'Goods' : classOf(list[0]), passengers, weight: list.reduce((sum, r) => sum + pmWeight(r.goods_items), 0), mode: 'approval' });
  }

  function validateTripDetails(form, category) {
    if (!category || category.status === 'Inactive') return fail('Choose a trip category.', 'trip_type_id');
    const goods = category.classification === 'Goods';
    if (!goods && !(Number(form.passenger_count) >= 1)) return fail('Number of passengers is required for Passenger trips.', 'passenger_count');
    if (goods && !form.goods_items?.length) return fail('Add a material item.', 'goods_items');
    if (goods) {
      for (const [i, item] of form.goods_items.entries()) {
        if (!norm(item.material)) return fail('Enter a material.', `goods_${i}_material`);
        if (item.material === 'Other' && !norm(item.custom_material)) return fail('Enter the material name.', `goods_${i}_custom_material`);
        if (!(Number(item.quantity) > 0)) return fail('Enter a quantity greater than zero.', `goods_${i}_quantity`);
        if (!item.unit) return fail('Choose a unit.', `goods_${i}_unit`);
        if (Number(item.weight_kg) < 0) return fail('Enter a weight of zero or more.', `goods_${i}_weight_kg`);
      }
    }
    if (!S().getById('locations', form.start_location_id)) return fail('Choose the start place.', 'start_location_id');
    if (!form.stops?.length) return fail('Add a stop.', 'stops');
    for (const [i, stop] of form.stops.entries()) {
      if (!S().getById('locations', stop.location_id)) return fail(`Choose a place for stop ${i + 1}.`, `stop_${i}_location_id`);
      if (!RS().ACTIVITIES[stop.activity]) return fail(`Choose what happens at stop ${i + 1}.`, `stop_${i}_activity`);
    }
    if (!PM_DESTINATIONS.includes(form.destination_action)) return fail('Choose what happens after the last stop.', 'destination_action');
    if (form.destination_action === 'Return to Base' && !S().getById('locations', form.return_location_id)) return fail('Choose where the driver should return.', 'return_location_id');
    return { ok: true };
  }

  function validateTripSchedule(form) {
    if (!form.trip_date) return fail('Enter the trip date.', 'trip_date');
    if (!form.start_time) return fail('Enter the start time.', 'start_time');
    if (!form.end_time) return fail('Enter the expected end time.', 'end_time');
    if (form.end_time === form.start_time) return fail('The trip ends when it starts. Enter a later end time.', 'end_time');
    return { ok: true };
  }

  // Who can arrange an outside vehicle: the active planners and heads whose role has the permission (the web form's list).
  function pmArrangers() {
    return S().peek('users').filter(u => u.status === 'Active' && ['Production Manager', 'Department Head'].includes(u.role) && S().roleCan(u.role, 'arrange_outside'));
  }

  function validateTripAssignment(form) {
    if (form.vehicle_mode === 'outside') {
      if (!S().getById('vehicleTypes', form.outside_type_id)) return fail('Choose the vehicle type.', 'outside_type_id');
      if (!pmArrangers().some(u => u.id === form.arranger_user_id)) return fail('Choose who arranges the vehicle.', 'arranger_user_id');
      return { ok: true, outside: true, conflicts: [], conflictText: '' };
    }
    const { start, end } = pmTripDates(form);
    const options = pmTripOptions(form);
    const vehicle = options.vehicles.find(v => v.vehicle.id === form.vehicle_id);
    const driver = options.drivers.find(d => d.driver.id === form.driver_id);
    if (!vehicle || !driver) return fail('Choose a vehicle and driver.', 'assignment');
    const conflicts = pmConflicts(form.vehicle_id, form.driver_id, start, end);
    const conflictText = conflicts.map(c => `${c.ref} (${c.resource.toLowerCase()})`).join(', ');
    const emergency = form.priority === 'Emergency';
    if (conflicts.length && !emergency) {
      return fail(`Busy at this time: ${conflictText}. Choose another driver, vehicle or time, or set the priority to Emergency.`, 'assignment');
    }
    const runVehicle = conflicts.find(c => c.kind === 'run' && c.resource === 'Vehicle');
    if (runVehicle) return fail(`The vehicle is on the staff run ${runVehicle.ref}. Choose another vehicle; staff runs keep their vehicle.`, 'assignment');
    // The admin emergency picker enables every vehicle in the selected class, but capacity still blocks saving.
    const capacity = vehicle.reasons.find(r => /^(Insufficient seating capacity|Overloaded)/.test(r));
    if (capacity) return fail(capacity, 'assignment');
    if (!vehicle.selectable) return fail(vehicle.reasons.join(', '), 'assignment');
    if (!driver.selectable) return fail(driver.reasons.join('; '), 'assignment');
    return { ok: true, driver, conflicts, conflictText };
  }

  function releaseDriver(driverId, from, to, jobId, { directCreation = false } = {}) {
    if (!pmCan('release_drivers')) return fail('You do not have permission to release drivers.');
    const job = S().getById('jobs', jobId);
    const driver = S().getDriverWithUser(driverId);
    if (!job || !ACTIVE(job.status) || job.driver_id !== driverId || !driver || !S().isPartTime(driver) ||
        from !== (job.planned_start || '').slice(11, 16) || to !== (job.expected_end || '').slice(11, 16)) {
      return fail('Choose the part-time driver and the times on an active trip.');
    }
    const existing = S().peek('driverReleases').find(r => r.job_id === jobId && r.driver_id === driverId && r.status !== 'Cancelled');
    if (existing) return { ok: true, release: existing, already: true };
    const window = pmTripWindow(job.planned_start, job.expected_end);
    if (!O().suggestDrivers({ ...window, excludeIds: [jobId] }).find(d => d.driver.id === driverId)?.needsRelease) {
      return fail('This driver does not need a production release for this trip.');
    }
    return S().batch(() => {
      const reason = directCreation ? `${S().getTripTypeName(job.trip_type_id)} ${tripRef(job)}` : `Trip ${tripRef(job)}`;
      const release = O().createRelease(driverId, job.date, from, to, reason, jobId);
      LOG('Trip Sheet', 'Release', `Released ${driver.full_name} from production for ${tripRef(job)}`, 'job', jobId, []);
      return { ok: true, release };
    });
  }

  function checkRelease(pick, form) {
    if (!pick.needsRelease) return null;
    if (!pmCan('release_drivers')) return fail('You do not have permission to release this driver from production.', 'assignment');
    return form.confirmRelease ? null : fail('Confirm the release from production.', 'release');
  }

  function createOutsideTrip(form, category, department_id, lastStop, opts) {
    const goods = category.classification === 'Goods';
    return RS().createDirectOutsideTrip({
      vehicle_type_id: form.outside_type_id, arranger_user_id: form.arranger_user_id, date: form.trip_date, start_time: form.start_time, end_time: form.end_time,
      start_location_id: form.start_location_id, end_location_id: lastStop.location_id, trip_type_id: category.id, priority: form.priority, department_id,
      destination_action: form.destination_action, return_location_id: form.destination_action === 'Return to Base' ? form.return_location_id : '',
      passenger_count: goods ? 0 : Number(form.passenger_count || 1), passenger_name: goods ? '' : norm(form.passenger_name), contact_number: goods ? '' : norm(form.contact_number),
      goods_items: goods ? form.goods_items : [], attachment: form.attachment || null, note: norm(form.outside_note) || norm(form.instructions), tasks: form.stops
    }, actorOfMe(), opts);
  }

  function createTrip(form, opts) {
    if (!pmCan('create_trips')) return fail('You do not have permission to create trips.');
    const category = S().getById('tripTypes', form.trip_type_id);
    const details = validateTripDetails(form, category);
    if (!details.ok) return details;
    const schedule = validateTripSchedule(form);
    if (!schedule.ok) return schedule;
    const assignment = validateTripAssignment(form);
    if (!assignment.ok) return assignment;
    const departments = RS().departments();
    const department_id = form.department_id || (RS().generalDepartment() || {}).id || null;
    if (!departments.some(d => d.id === department_id)) return fail('Choose a department.', 'department_id');
    const lastStop = form.stops[form.stops.length - 1];
    if (assignment.outside) return createOutsideTrip(form, category, department_id, lastStop, opts);
    const releaseError = checkRelease(assignment.driver, form);
    if (releaseError) return releaseError;
    const emergencyReason = norm(form.emergencyReason);
    // Recheck the exact duties confirmed in the sheet if another operator changed assignments.
    if (assignment.conflicts.length && (!emergencyReason || form.confirmedConflicts !== assignment.conflictText)) {
      return fail('Confirm the emergency reason and the affected duties.', 'emergency');
    }

    const goods = category.classification === 'Goods';
    const airport = /airport/i.test(category.name) || (category.extra_fields || []).includes('flight_details');
    const dates = pmTripDates(form);
    const at = atOf(opts);
    const actor = pmActor();
    const number = nextTripNumber();
    const driverName = assignment.driver.driver.full_name;
    return S().batch(() => {
      const jobs = assignment.conflicts.filter(c => c.kind === 'trip');
      jobs.forEach(c => {
        S().update('jobs', c.id, { status: 'Pending Assignment', driver_id: null, vehicle_id: null });
        tripLog(c.id, `Displaced by Emergency Trip (${actor}) — returned to Pending Assignment`, at);
      });
      assignment.conflicts.filter(c => c.kind === 'run' && c.resource === 'Driver').forEach(c => {
        const run = c.is_projected ? E().materializeProjectedRun(c.id) : S().getById('dailyTransportRuns', c.id);
        if (!run) return;
        const history = [...(run.assignment_history || []), { id: `DAH-${Date.now()}`, type: 'Emergency', from_driver_id: run.driver_id, to_driver_id: null,
          reason: `Driver taken for an emergency trip: ${emergencyReason}`, changed_by: actor, changed_at: at.stamp }];
        S().update('dailyTransportRuns', run.id, { driver_id: null, status: 'Unassigned', driver_reason: `${S().getDriverName(run.driver_id)} was taken for an emergency trip`,
          assignment_history: history, overrides: { ...(run.overrides || {}), driver: true } });
      });
      const job = S().create('jobs', {
        trip_type_id: category.id, vehicle_class: category.classification, priority: form.priority === 'Emergency' ? 'Emergency' : (['Fixed', 'Flexible'].includes(form.priority) ? form.priority : (category.default_priority || 'Fixed')),
        source_type: 'Direct Job', vehicle_request_id: null, repeat_series_id: null, date: form.trip_date,
        planned_start: dates.start, expected_end: dates.end, vehicle_id: form.vehicle_id, driver_id: form.driver_id,
        passenger_count: goods ? 0 : Number(form.passenger_count || 1), passenger_name: goods ? '' : norm(form.passenger_name),
        contact_number: goods ? '' : norm(form.contact_number), flight_number: !goods && airport ? norm(form.flight_number) : '',
        flight_datetime: !goods && airport ? (form.flight_datetime || '') : '', goods_items: goods ? form.goods_items : [], total_weight_kg: goods ? pmWeight(form.goods_items) : 0,
        start_location_id: form.start_location_id, end_location_id: lastStop.location_id, destination_action: form.destination_action,
        return_location_id: form.destination_action === 'Return to Base' ? form.return_location_id : null, instructions: norm(form.instructions),
        attachment: form.attachment || '', status: 'Assigned', job_number: number, trip_number: number,
        revised_end: null, actual_start: null, actual_end: null, created_by: actor, cancel_reason: '',
        department_id, vehicle_mode: 'company',
        vehicle_type_id: (S().getById('vehicles', form.vehicle_id) || {}).vehicle_type_id || null
      }, 'JOB');
      tripLog(job.id, `Trip Assigned by ${actor} (${driverName})`, at);
      // The same writer as the web form. One stop is the trip's end point, as on an approved request.
      RS().saveTripStops(job.id, form.stops, actorOfMe());
      if (form.stops.length === 1 && job.destination_action === PM_DESTINATIONS[0]) {
        const only = RS().tasksOfTrip(job.id)[0];
        S().update('jobTasks', only.id, { trip_point: 'end', planned_time: only.planned_time || form.end_time });
      }
      if (assignment.driver.needsRelease) releaseDriver(job.driver_id, form.start_time, form.end_time, job.id, { directCreation: true });
      const related = { type: 'job', id: job.id };
      const recipient = { driver_id: job.driver_id };
      if (job.priority === 'Emergency') {
        const roster = O().getDriverOnCallAt(job.driver_id, job.date, tmin(form.start_time));
        if (roster) O().logCallout({ rosterId: roster.id, driverId: job.driver_id, vehicleId: job.vehicle_id, date: job.date,
          time: form.start_time, jobId: job.id, reason: job.instructions || category.name });
        O().notifyEvent('emergency_trip', recipient, `EMERGENCY ${number}`, `EMERGENCY ${number}: ${S().getLocationName(job.start_location_id)} to ${S().getLocationName(job.end_location_id)} at ${form.start_time}.`, related);
      } else {
        O().notifyEvent('trip_assigned', recipient, `Trip ${number}`, `${number}: ${category.name} on ${V().formatDayShort(job.date)} at ${form.start_time}. Pick up at ${S().getLocationName(job.start_location_id)}.`, related);
      }
      global.NotificationService.notify('Trip Assigned', `1 trip(s) (${category.name}) assigned to ${driverName}.`, 'job', job.id);
      LOG('Trip Sheet', 'Create', `Created 1 ${category.name} trip(s)`, 'job', job.id, []);
      return { ok: true, job };
    });
  }

  function reassignTrip(jobId, form, opts) {
    if (!pmCan('create_trips')) return fail('You do not have permission to reassign trips.');
    const job = S().getById('jobs', jobId);
    if (!job || !ACTIVE(job.status)) return fail('This trip can no longer be reassigned.');
    if (form.originalVehicle !== job.vehicle_id || form.originalDriver !== job.driver_id) return fail('The trip assignment changed. Close this sheet and try again.');
    const reason = norm(form.reason);
    if (!reason) return fail('Enter a reassignment reason.', 'reason');
    if (job.status === 'On Trip' && job.driver_id !== form.driverId) return fail('This trip is on the road. Record the change in the trip log instead of reassigning.');
    const options = pmReassignOptions(job);
    const vehicle = options.vehicles.find(v => v.vehicle.id === form.vehicleId);
    const pick = options.drivers.find(d => d.driver.id === form.driverId);
    if (!vehicle?.selectable || !pick?.selectable) return fail('Choose an available vehicle and driver.');
    const releaseError = checkRelease(pick, form);
    if (releaseError) return releaseError;
    const number = tripRef(job);
    const related = { type: 'job', id: jobId };
    return S().batch(() => {
      const updated = S().update('jobs', jobId, { vehicle_id: form.vehicleId, driver_id: form.driverId, status: job.status === 'On Trip' ? 'On Trip' : 'Assigned' });
      if (pick.needsRelease) releaseDriver(form.driverId, (job.planned_start || '').slice(11, 16), (job.expected_end || '').slice(11, 16), jobId);
      RS().tellReassigned(job, reason);
      O().notifyEvent('trip_assigned', { driver_id: form.driverId }, `Trip ${number}`,
        `${number} (${S().getTripTypeName(job.trip_type_id)}) on ${V().formatDayShort(job.date)} at ${(job.planned_start || '').slice(11, 16)} is assigned to you.`, related);
      tripLog(jobId, `Reassigned by ${pmActor()} to ${pick.driver.full_name} / ${S().getVehicleFullLabel(form.vehicleId)}: ${reason}`, atOf(opts));
      global.NotificationService.notify('Trip Assigned', `${number} reassigned to ${pick.driver.full_name}.`, 'job', jobId);
      LOG('Trip Sheet', 'Reassign', `Reassigned ${number}: ${reason}`, 'job', jobId, []);
      return { ok: true, job: updated };
    });
  }

  function cancelTrip(jobId, reason, opts) {
    if (!pmCan('create_trips')) return fail('You do not have permission to cancel trips.');
    // H8 lives in RequestService (requests back to Pending, one log, one push). Do not write the trip again here.
    return RS().cancelTrip(jobId, reason, RS().actorUser(me().id), opts);
  }

  const whenText = v => `${V().formatDayShort(String(v).slice(0, 10))} ${String(v).slice(11, 16)}`;

  // A planner may not decide on an own request; the other planner does.
  function reviewableRequest(requestId, statuses = ['Pending']) {
    if (!pmCan('approve_requests')) return fail('You do not have permission to review requests.');
    const request = S().getById('vehicleRequests', requestId);
    if (!request || !statuses.includes(request.status) || (request.status === 'Pending' && request.linked_job_id)) return fail('This request has already been processed.');
    if (request.requester_id === currentUserId()) return fail('Waiting for another approver.');
    return { ok: true, request };
  }
  function reviewableAll(ids) {
    const list = [];
    for (const id of [...new Set([].concat(ids || []))]) {
      const result = reviewableRequest(id);
      if (!result.ok) return { ...result, error: list.length || [].concat(ids).length > 1 ? `${id}: ${result.error}` : result.error };
      list.push(result.request);
    }
    return list.length ? { ok: true, list } : fail('Choose a request.');
  }
  // A flexible request is planned inside the time the requester gave.
  function outsideWindow(list, start) {
    const late = list.find(r => r.priority === 'Flexible' && r.window_from && r.needed_by && (start < r.window_from.slice(0, 16) || start > r.needed_by.slice(0, 16)));
    return late ? fail(`${late.request_number || late.id} is flexible: ${whenText(late.window_from)} to ${whenText(late.needed_by)}. Choose a start inside that time.`, 'start') : null;
  }

  // Outcomes 1 and 3: a new company trip for one request, or for several together.
  function planRequests(ids, form, opts) {
    const result = reviewableAll(ids);
    if (!result.ok) return result;
    const { list } = result;
    const { start, end, vehicleId, driverId } = form;
    if (!start || !end || !vehicleId || !driverId || end <= start) return fail('Choose the start, a later end, a vehicle and a driver.');
    const windowError = outsideWindow(list, start);
    if (windowError) return windowError;
    const conflicts = pmConflicts(vehicleId, driverId, start, end);
    if (conflicts.length) return fail(`Busy at this time: ${conflicts.map(c => `${c.ref} (${c.resource.toLowerCase()})`).join(', ')}.`, 'conflicts');
    const options = pmApprovalOptions(list, form);
    const vehicle = options.vehicles.find(v => v.vehicle.id === vehicleId);
    const pick = options.drivers.find(d => d.driver.id === driverId);
    if (!vehicle?.selectable) return fail(vehicle ? `${vehicle.vehicle.registration_number}: ${vehicle.reasons.join(', ')}.` : 'Choose a vehicle.', 'vehicle');
    if (!pick?.selectable) return fail(pick ? `${pick.driver.full_name}: ${pick.reasons.join('; ')}.` : 'Choose a driver.', 'driver');
    const releaseError = checkRelease(pick, form);
    if (releaseError) return releaseError;
    const category = S().getById('tripTypes', list[0].trip_type_id);
    const single = list.length === 1;
    const res = RS().planNewTrip(list.map(r => r.id), {
      date: start.slice(0, 10), start_time: start.slice(11, 16), end_time: end.slice(11, 16), vehicle_id: vehicleId, driver_id: driverId,
      ...(single ? { passengers: category?.classification === 'Goods' ? 0 : Number(form.passengers || 1) } : {}),
      remarks: norm(form.remarks), release: !!form.confirmRelease,
      flight_number: single && /airport/i.test(category?.name || '') ? norm(form.flightNumber) : '', flight_time: norm(form.flightTime)
    }, { ...actorOfMe(), name: pmActor() }, { ...(single ? { legacyEndPoint: true } : {}), at: atOf(opts).stamp });
    return res.ok ? { ...res, request: S().getById('vehicleRequests', list[0].id) } : res;
  }
  const approveRequest = (requestId, form, opts) => planRequests([requestId], form || {}, opts);

  // Outcome 2.
  function addRequestToTrip(requestId, jobId, opts) {
    const result = reviewableRequest(requestId);
    return result.ok ? RS().addToTrip(requestId, jobId, actorOfMe(), opts) : result;
  }
  // Outcome 4: the planner names the arranger, or approves the head's own arrangement.
  function approveOutside(ids, form, opts) {
    const result = reviewableAll(ids);
    if (!result.ok) return result;
    const windowError = form.date && form.start_time ? outsideWindow(result.list, `${form.date}T${form.start_time}`) : null;
    return windowError || RS().planOutside(result.list.map(r => r.id), form, actorOfMe(), opts);
  }
  function approveHeadArrangement(requestId, opts) {
    const result = reviewableRequest(requestId);
    return result.ok ? RS().approveHeadArrangement(requestId, actorOfMe(), opts) : result;
  }
  function rejectRequest(requestId, reason, opts) {
    const result = reviewableRequest(requestId);
    if (!result.ok) return result;
    return norm(reason) ? RS().rejectRequest(requestId, reason, actorOfMe(), opts) : fail('Enter a rejection reason.', 'reason');
  }
  // The requester changed an approved request.
  function keepPlan(requestId, opts) {
    const result = reviewableRequest(requestId, ['Change requested']);
    return result.ok ? RS().keepPlan(requestId, actorOfMe(), opts) : result;
  }
  function planAgain(requestId, opts) {
    const result = reviewableRequest(requestId, ['Change requested']);
    return result.ok ? RS().planAgain(requestId, actorOfMe(), opts) : result;
  }

  // The order of a trip's open stops, suggested or moved by hand.
  function applyStopOrder(jobId, taskIds, opts) {
    if (!pmCan('create_trips')) return fail('You do not have permission to change trips.');
    const job = S().getById('jobs', jobId);
    if (!job || !ACTIVE(job.status)) return fail('This trip is over.');
    return RS().applyOrder(jobId, taskIds, actorOfMe(), opts);
  }
  // Add to this trip, from the driver's day: the stops typed in a new trip join a trip that has not started.
  function addStopsToTrip(jobId, stops, opts) {
    if (!pmCan('create_trips')) return fail('You do not have permission to change trips.');
    const job = S().getById('jobs', jobId);
    if (!job || job.vehicle_mode === 'outside' || job.actual_start || !ACTIVE(job.status) || job.status === 'On Trip') return fail('This trip can take no more stops.');
    const fresh = (stops || []).filter(s => s.location_id);
    if (!fresh.length) return fail('Add a stop first.', 'stops');
    const old = [...S().peek('jobPickupPoints').filter(p => p.job_id === jobId).map(p => ({ ...p, kind: 'pickup', description: p.instructions || '' })),
      ...S().peek('jobTasks').filter(t => t.job_id === jobId).map(t => ({ ...t, kind: 'task' }))].sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
    const number = tripRef(job);
    const names = fresh.map(s => S().getLocationName(s.location_id)).join(', ');
    return S().batch(() => {
      const saved = RS().saveTripStops(jobId, [...old, ...fresh], actorOfMe());
      if (!saved.ok) return saved;
      tripLog(jobId, `${names} added by ${pmActor()}`, atOf(opts));
      O().notifyEvent('trip_changed', { driver_id: job.driver_id }, `Trip ${number}`, `${number}: new stop${fresh.length > 1 ? 's' : ''} ${names}.`, { type: 'job', id: jobId });
      LOG('Trip Sheet', 'Update', `Added ${names} to ${number}`, 'job', jobId, []);
      return { ok: true, job: S().getById('jobs', jobId) };
    });
  }
  function askBringBack(vehicleId, opts) {
    return RS().askBringBack(vehicleId, actorOfMe(), opts);
  }


  global.FieldService = {
    resetDemo: () => S().resetDemoData(),
    syncTransportRuns: () => E().syncFutureRuns(),
    me, myDriver, can, inbox, unreadCount, markRead, markAllRead, now, onDataChange,
    // S02
    APP_ROLES, DEMO_PASSWORD, findUserByEmail, login, logout, changePassword, requestCode, getChallenge, verifyCode, resetPassword, passwordProblem, helpContact,
    myAbsences, markNotTravelling, cancelNotTravelling,
    myTransport, nextRide, runStops,
    myRequests, createRequest, editRequest, cancelRequest,
    decideChange, recordBooking, markOutsideDone, cancelOutside, savePlace,
    // S03
    driverToday, driverTrips, runView, tripView, categoryIcon, isPlaceholderPod, isDeliveryTask,
    startRun, reachStop, reportRunDelay, startTrip, reachPoint, reachTask, completeTask, finishNeedsPod, setDestinationPhase, addPod, finishTrip, reportTripDelay, flagProblem,
    // S04
    ISSUE_TYPES, SEVERITIES, MOTORABILITIES, ODO_WARN_KM, myVehicles, vehicleView, licenceInfo, odometerState, startReadingFor, lastReading,
    logOdometer, validateIssue, reportIssue, onCallSlots, setOnCallAvailability, driverSheet, driverHours,
    // v1.1 (R8)
    breakOptions, startBreak, endBreak, answerBringBack, bringBackDone, askChange,
    // S05
    PM_DESTINATIONS, pmOpenRequests, pmTripOptions, pmReassignOptions, pmApprovalOptions,
    validateTripDetails, validateTripSchedule, validateTripAssignment, createTrip, reassignTrip, cancelTrip, approveRequest, rejectRequest, releaseDriver,
    pmArrangers, planRequests, addRequestToTrip, approveOutside, approveHeadArrangement, keepPlan, planAgain, applyStopOrder, addStopsToTrip, askBringBack
  };
})(window);
