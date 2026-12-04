(function (global) {
  'use strict';

  // FieldService: the mobile app's data layer (Mobile app, Dec 2026).
  // Every app action that writes data goes through this file, so DATA_CONTRACT.md has one place to follow.
  // S01: session-independent helpers. S02: account (login, passwords), not travelling, vehicle requests, my transport.
  // Driver and PM actions (startRun, createTrip, ...) arrive in later sessions.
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

// ================================================================== S02
  const V = () => global.ValidationService;
  const E = () => global.DailyTransportEngine;
  const stamp = () => S().nowTimestamp();
  const APP_ROLES = ['Employee', 'Driver', 'Production Manager', 'Management'];
  const fail = (error, field) => ({ ok: false, error, field: field || null });
  const norm = (v) => String(v || '').trim();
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
    if (!APP_ROLES.includes(u.role)) return fail('This account is for the web panel. Use the admin panel to log in.', 'form');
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
  function codeKey() { return 'fdms_app_otp:' + ((global.AppAuth && global.AppAuth.slot) || 'main'); }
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
      .sort((a, b) => String(b.reported_at).localeCompare(String(a.reported_at)))[0] || null;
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
    return S().peek('vehicleRequests').filter(r => r.requester_id === uid).map(r => ({ ...r }))
      .sort((a, b) => (b._created_seq || 0) - (a._created_seq || 0));
  }

  function nextRequestNumber() {
    let max = 0;
    S().peek('vehicleRequests').forEach(r => {
      [r.id, r.request_number].forEach(v => { const m = String(v || '').match(/^REQ-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
    });
    return `REQ-${String(max + 1).padStart(4, '0')}`;
  }

  // Production managers who may approve (Settings → Roles), never the requester.
  function approversFor(requesterId) {
    return S().peek('users').filter(u => u.status === 'Active' && u.role === 'Production Manager' && u.id !== requesterId && S().roleCan(u.role, 'approve_requests'));
  }

  const DEFAULT_REQUEST_MINUTES = 90; // when no return time is given; the approver confirms the end time

  // form: { trip_type_id, pickup_location_id, drop_location_id, date, time, passengers, guest_details, purpose, instructions,
  //         return_needed, return_time, flight_number, flight_time, hospital_mode, goods_items: [{material, custom_material, quantity, unit, weight_kg}] }
  function validateRequest(form, u) {
    const errors = {};
    const cat = form.trip_type_id ? S().getById('tripTypes', form.trip_type_id) : null;
    if (!cat || cat.status === 'Inactive') errors.trip_type_id = 'Choose what the trip is for.';
    const isGoods = cat && cat.classification === 'Goods';
    const locOk = (id) => !!(id && S().getById('locations', id));
    if (!locOk(form.pickup_location_id)) errors.pickup_location_id = 'Choose where to start.';
    if (!locOk(form.drop_location_id)) errors.drop_location_id = 'Choose where to go.';
    if (!errors.pickup_location_id && !errors.drop_location_id && form.pickup_location_id === form.drop_location_id) errors.drop_location_id = 'Choose a different place from the start.';
    const ref = S().getRefDate();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(norm(form.date))) errors.date = 'Choose the date.';
    else if (form.date < ref) errors.date = 'Choose today or a later date.';
    if (!/^\d{2}:\d{2}$/.test(norm(form.time))) errors.time = 'Choose the time.';
    else if (form.date === ref && V().timeToMinutes(form.time) < S().getNowMinutes()) errors.time = `Choose a time after ${S().getNowTime()}.`;
    if (!isGoods) {
      const n = Number(form.passengers);
      if (!Number.isInteger(n) || n < 1) errors.passengers = 'At least 1 passenger.';
      else if (n > 60) errors.passengers = 'For more than 60 people, call your administrator.';
    } else {
      const items = form.goods_items || [];
      if (!items.length) errors.goods_items = 'Add at least one item.';
      else if (items.some(g => !g.material || (g.material === 'Other' && !norm(g.custom_material)) || !(Number(g.quantity) > 0) || !g.unit)) errors.goods_items = 'Each item needs a material, a quantity and a unit.';
    }
    if (form.return_needed) {
      if (!/^\d{2}:\d{2}$/.test(norm(form.return_time))) errors.return_time = 'Choose when you need to be back.';
      else if (!errors.time && V().timeToMinutes(form.return_time) <= V().timeToMinutes(form.time)) errors.return_time = 'The return must be after the start time.';
    }
    if (cat && (cat.extra_fields || []).includes('flight_details') && form.flight_time && !/^\d{2}:\d{2}$/.test(form.flight_time)) errors.flight_time = 'Choose the flight time.';
    if (norm(form.purpose).length < 3) errors.purpose = 'Say why you need the vehicle.';
    if (norm(form.purpose).length > 200) errors.purpose = 'Keep it under 200 characters.';
    if (norm(form.instructions).length > 300) errors.instructions = 'Keep it under 300 characters.';
    if (norm(form.guest_details).length > 120) errors.guest_details = 'Keep it under 120 characters.';
    if (!u || !can('request_vehicle', u.id)) errors.form = 'You cannot request a vehicle. Ask your administrator.';
    return errors;
  }

  function submitRequest(form) {
    const u = me();
    const errors = validateRequest(form || {}, u);
    if (Object.keys(errors).length) return { ok: false, errors, error: errors.form || Object.values(errors)[0] };
    const cat = S().getById('tripTypes', form.trip_type_id);
    const isGoods = cat.classification === 'Goods';
    const ef = cat.extra_fields || [];
    const start = `${form.date}T${form.time}`;
    const end = form.return_needed ? `${form.date}T${form.return_time}`
      : (() => { const m = V().timeToMinutes(form.time) + DEFAULT_REQUEST_MINUTES; return m >= 1440 ? `${V().addDaysToDate(form.date, 1)}T${V().minutesToTime(m - 1440)}` : `${form.date}T${V().minutesToTime(m)}`; })();
    // The admin's approval copies `instructions` into the trip, so the details the category asks for travel with it.
    const lines = [];
    if (ef.includes('flight_details') && (norm(form.flight_number) || form.flight_time)) lines.push(`Flight ${norm(form.flight_number) || ''}${form.flight_time ? ' at ' + form.flight_time : ''}`.replace(/\s+/g, ' ').trim() + '.');
    if (ef.includes('hospital_details') && form.hospital_mode) lines.push(`Hospital: ${form.hospital_mode}.`);
    if (form.return_needed) lines.push(`Return trip needed, back by ${form.return_time}.`);
    if (norm(form.instructions)) lines.push(norm(form.instructions));
    const goods = isGoods ? (form.goods_items || []).map(g => ({
      material: g.material, custom_material: g.material === 'Other' ? norm(g.custom_material) : '',
      quantity: Number(g.quantity), unit: g.unit, weight_kg: g.weight_kg === '' || g.weight_kg === null || g.weight_kg === undefined ? null : Number(g.weight_kg)
    })) : [];
    const num = nextRequestNumber();
    const name = nameOf(u);
    const day = V().formatDayShort(form.date);
    const from = S().getLocationName(form.pickup_location_id);
    const to = S().getLocationName(form.drop_location_id);
    const rec = {
      // Same fields as the seed requests:
      guest_details: isGoods ? '' : norm(form.guest_details), instructions: lines.join(' '),
      reviewed_by: '', reviewed_at: null, approval_remarks: '', rejection_reason: '', linked_job_id: null,
      goods_items: goods, passengers: isGoods ? 0 : Number(form.passengers),
      id: num, request_number: num, requester_id: u.id, trip_type_id: cat.id,
      requested_start: start, requested_end: end,
      pickup_location_id: form.pickup_location_id, drop_location_id: form.drop_location_id,
      purpose: norm(form.purpose), status: 'Pending',
      // New, additive (Mobile app, Dec 2026):
      created_at: stamp(), source: 'App', return_needed: !!form.return_needed,
      flight_number: ef.includes('flight_details') ? norm(form.flight_number) : '', flight_time: ef.includes('flight_details') ? (form.flight_time || '') : '',
      hospital_mode: ef.includes('hospital_details') ? (form.hospital_mode || '') : ''
    };
    let created = null;
    S().batch(() => {
      created = S().create('vehicleRequests', rec, 'REQ');
      const msg = `${name} asks for ${cat.name} on ${day} at ${form.time}: ${from} → ${to}.`;
      global.NotificationService.notify('New vehicle request', `${num} from ${name}: ${cat.name} on ${day} at ${form.time}, ${from} → ${to}.`, 'vehicleRequest', num);
      approversFor(u.id).forEach(pm => global.OpsService.notifyEvent('request_submitted', { user_id: pm.id }, `New request ${num}`, msg, { type: 'vehicleRequest', id: num }));
      global.ActivityLogService.log('Vehicle Requests', 'Create', `${name} requested ${num}: ${cat.name} on ${form.date} ${form.time}, ${from} → ${to}`, 'vehicleRequest', num, []);
    });
    return { ok: true, request: created };
  }

  // Pending → cancelled. Approved → cancelled with its trip, exactly as the admin's "The requester asked to cancel"
  // (pages/vehicle-requests/vehicle-requests.js, the detail's Cancel request). A trip on the road or done cannot be cancelled here.
  function cancelRequest(requestId, reason) {
    const r = S().getById('vehicleRequests', requestId);
    const u = me();
    if (!r || !u || r.requester_id !== u.id) return fail('This request was not found.', 'form');
    if (!['Pending', 'Approved'].includes(r.status)) return fail(`This request is already ${r.status.toLowerCase()}.`, 'form');
    const why = norm(reason);
    if (!why) return fail('Choose a reason.', 'reason');
    const linkedJob = r.linked_job_id ? S().getById('jobs', r.linked_job_id) : null;
    if (linkedJob && ['On Trip', 'Completed'].includes(linkedJob.status)) return fail(`The trip is ${linkedJob.status === 'On Trip' ? 'already on the road' : 'already done'}. Call the driver or a production manager.`, 'form');
    const name = nameOf(u);
    const tripNo = linkedJob ? (linkedJob.trip_number || linkedJob.job_number) : '';
    S().batch(() => {
      S().update('vehicleRequests', r.id, { status: 'Cancelled', cancel_reason: why });
      if (linkedJob && !['Completed', 'Cancelled', 'On Trip'].includes(linkedJob.status)) {
        S().update('jobs', linkedJob.id, { status: 'Cancelled', cancel_reason: `Request cancelled: ${why}` });
        S().create('jobStatusLogs', { job_id: linkedJob.id, time: stamp(), event: `Cancelled because request ${r.request_number} was cancelled: ${why}` }, 'JSL');
        global.OpsService.notifyEvent('trip_cancelled', { driver_id: linkedJob.driver_id }, `${tripNo} cancelled`, `${tripNo} is cancelled: ${why}`, { type: 'job', id: linkedJob.id });
      }
      global.ActivityLogService.log('Vehicle Requests', 'Cancel', `Cancelled ${r.request_number}: ${why}`, 'vehicleRequest', r.id, []);
      global.NotificationService.notify('Vehicle request cancelled', `${r.request_number} cancelled by ${name}: ${why}${tripNo ? `. Trip ${tripNo} is cancelled and the driver is told.` : ''}`, 'vehicleRequest', r.id);
      approversFor(u.id).forEach(pm => global.OpsService.notifyEvent('request_cancelled', { user_id: pm.id }, `${r.request_number} cancelled`, `${name} cancelled ${r.request_number}: ${why}${tripNo ? ` (trip ${tripNo} cancelled)` : ''}.`, { type: 'vehicleRequest', id: r.id }));
    });
    return { ok: true, request: S().getById('vehicleRequests', r.id), tripCancelled: !!(linkedJob && linkedJob.status !== 'Cancelled') };
  }

  global.FieldService = {
    me, myDriver, can, inbox, unreadCount, markRead, markAllRead, now, onDataChange,
    // S02
    APP_ROLES, DEMO_PASSWORD, findUserByEmail, login, logout, changePassword, requestCode, getChallenge, verifyCode, resetPassword, passwordProblem, helpContact,
    myAbsences, markNotTravelling, cancelNotTravelling,
    myTransport, nextRide, runStops,
    myRequests, validateRequest, submitRequest, cancelRequest, nextRequestNumber, approversFor
  };
})(window);
