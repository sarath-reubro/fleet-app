(function (global) {
  'use strict';

  // v1.1 shared rules (data model 3.2, spec v1.1 of 18 Dec 2026). The admin panel and the mobile app both load this file,
  // so a rule is written once:
  //   departments and permissions, with department scope (spec 3, 11; decision 12);
  //   the request lifecycle and the change / cancel table (spec 4, 5);
  //   planning: new trip, add to trip, combine, outside vehicle, a head's own arrangement, keep the plan (spec 4.2, 8);
  //   Can go with, Suggest order and the driver's day (spec 7);
  //   Job Done outcomes, closing a request and Request again (spec 4.3, 4.5);
  //   a driver's change at the site, answered by the requester, escalated after N minutes (spec 6);
  //   breaks, vehicle custody, bring back, On break and hours (spec 10);
  //   outside bookings: To arrange → Booked → Completed / Cancelled (spec 8);
  //   live location helpers (spec 9) and a notification for every new event (spec 13).
  // Every action takes an explicit actor (who does it) and an optional at ('YYYY-MM-DDTHH:mm[:ss]', the demo clock by default),
  // and returns { ok: true, ... } or { ok: false, error, field }. Nothing here draws a screen.

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const LOG = (...a) => (global.ActivityLogService ? global.ActivityLogService.log(...a) : null);
  const ADMIN_NOTE = (...a) => (global.NotificationService ? global.NotificationService.notify(...a) : null);
  // One bell note per event. A second call for the same title and record does not add another.
  function adminNoteOnce(title, message, relatedType, relatedId) {
    const have = S().peek('notifications').some(n => n.title === title && n.related_type === relatedType && String(n.related_id) === String(relatedId));
    if (have) return null;
    return ADMIN_NOTE(title, message, relatedType, relatedId);
  }
  const FIELD_WORDS = { purpose: 'Purpose', instructions: 'Instructions', passengers: 'Passengers', passenger_names: 'Passenger names', priority: 'Priority', goods_items: 'Goods', return_needed: 'Return', return_time: 'Return time', fixed_at: 'Time', window_from: 'Window from', needed_by: 'Needed by', start_location_id: 'Start', vehicle_type_id: 'Vehicle type', outside_self_arrange: 'Outside vehicle', attachment: 'Attachment', flight_number: 'Flight', flight_time: 'Flight time', hospital_mode: 'Hospital', tasks: 'Stops', department_id: 'Department', trip_type_id: 'Category' };
  const fieldWord = (k) => FIELD_WORDS[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ') : k);

  // ---------------------------------------------------------------- constants
  const PRIORITIES = ['Emergency', 'Fixed', 'Flexible'];
  const PRIORITY_RANK = { Emergency: 0, Fixed: 1, Flexible: 2 };
  const REQUEST_STATUSES = ['Pending', 'Change requested', 'Approved', 'In progress', 'Completed', 'Partly done', 'Rejected', 'Cancelled'];
  const CLOSED_REQUEST = ['Completed', 'Partly done', 'Rejected', 'Cancelled'];
  const ACTIVITIES = { drop: 'Drop', pick_up: 'Pick up', collect: 'Collect', deliver: 'Deliver', purchase: 'Purchase', bank: 'Bank', documents: 'Documents', other: 'Other' };
  const OUTCOMES = { done: 'Done', partly_done: 'Partly done', not_done: 'Not done' };
  const OUTSIDE_STATUSES = ['To arrange', 'Booked', 'Completed', 'Cancelled'];
  const CHANGE_KINDS = { move_task: 'This task is at another place', add_stop: 'Add a stop' };
  const BRING_BACK_ANSWERS = ['On my way', "Can't now"];
  const BRING_BACK_OPEN = ['Asked', 'On my way'];
  const EVENTS = ['request_submitted', 'emergency_request', 'request_changed', 'request_cancelled', 'task_cancelled_by_requester', 'trip_updated',
    'driver_change_asked', 'driver_change_escalated', 'driver_change_decided', 'outside_to_arrange', 'outside_booked', 'bring_back', 'bring_back_answer',
    'task_partly_done', 'request_closed', 'request_approved', 'request_rejected', 'trip_started', 'trip_completed', 'trip_cancelled', 'trip_assigned', 'trip_changed'];
  // Prototype estimates for "extra time" and Suggest order (straight-line distance is enough, spec 7).
  const AVG_KMH = 30;
  const STOP_MINUTES = 15;
  const FIXED_WINDOW_MIN = 60;

  // ---------------------------------------------------------------- small helpers
  const fail = (error, field) => ({ ok: false, error, field: field || null });
  const norm = (v) => String(v === null || v === undefined ? '' : v).trim();
  const fullName = (u) => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ').trim() : '');
  const userName = (id) => fullName(S().getById('users', id));
  const locName = (id) => S().getLocationName(id);
  const settings = () => S().peekSettings() || {};
  const setting = (k, d) => { const v = settings()[k]; return v === undefined || v === null || v === '' ? d : v; };
  const stamp16 = (s) => String(s || '').slice(0, 16);
  const dateOf = (s) => String(s || '').slice(0, 10);
  const timeOf = (s) => String(s || '').slice(11, 16);
  const tm = (t) => V().timeToMinutes(t);
  const hm = (m) => V().minutesToTime(m);
  function nowAt(opts) {
    const raw = norm(opts && opts.at) || S().nowTimestamp();
    const full = raw.length === 16 ? `${raw}:00` : raw;
    return { stamp: full, date: dateOf(full), time: timeOf(full) };
  }
  // Minutes on one absolute scale, so times on different days compare and subtract.
  function absMin(s) {
    const d = dateOf(s); const t = timeOf(s);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{2}:\d{2}$/.test(t)) return null;
    return S().daysBetween('2026-01-01', d) * 1440 + tm(t);
  }
  function fromAbs(m) {
    const day = Math.floor(m / 1440);
    return `${V().addDaysToDate('2026-01-01', day)}T${hm(m - day * 1440)}`;
  }
  const dayLabel = (d) => V().formatDayShort(d);
  const when = (s) => `${dayLabel(dateOf(s))} ${timeOf(s)}`;
  const tripNo = (j) => (j ? j.trip_number || j.job_number || j.id : '');
  const endSentence = (t) => `${String(t).replace(/\.+$/, '')}.`; // "Jayesh M." + "." → one full stop

  // ---------------------------------------------------------------- actors
  // actor = { kind: 'user' | 'admin' | 'system', id, name, role, user? }
  function actorUser(userId) {
    const u = S().getById('users', userId);
    return u ? { kind: 'user', id: u.id, user: u, name: fullName(u), role: u.role } : null;
  }
  function actorAdmin(admin) {
    const a = admin || (global.AuthService && !isAppShim() ? global.AuthService.getCurrentAdmin() : null) || S().getById('admins', 'ADM-000');
    return { kind: 'admin', id: a ? a.id : 'ADM-000', name: a ? `${a.first_name} ${a.last_name}`.trim() : 'Administrator', role: 'Administrator' };
  }
  const SYSTEM = { kind: 'system', id: null, name: 'System', role: 'System' };
  function isAppShim() { return !!(global.AppAuth); }
  // Who is acting in this window: the app user (app), or the signed-in admin (web panel).
  function currentActor() {
    if (!global.AuthService) return null;
    const a = global.AuthService.getCurrentAdmin();
    if (!a) return null;
    return a.is_app_user ? actorUser(a.id) : actorAdmin(a);
  }
  const actorDriverId = (actor) => {
    if (!actor || actor.kind !== 'user') return null;
    const d = S().peek('driverProfiles').find(x => x.user_id === actor.id);
    return d ? d.id : null;
  };

  // ---------------------------------------------------------------- departments and permissions (spec 3, 11)
  function departments({ includeGeneral = true, includeInactive = false } = {}) {
    return S().getAll('departments').filter(d => (includeInactive || d.status === 'Active') && (includeGeneral || !d.is_system));
  }
  function generalDepartment() { return S().peek('departments').find(d => d.is_system) || null; }
  function departmentName(id) { const d = id ? S().getById('departments', id) : null; return d ? d.name : ''; }
  function departmentHeads(depId) {
    return S().peek('users').filter(u => u.role === 'Department Head' && u.department_id === depId && u.status === 'Active').map(u => ({ ...u }));
  }
  function departmentInUse(depId) {
    return S().peek('users').some(u => u.department_id === depId) || S().peek('vehicleRequests').some(r => r.department_id === depId) || S().peek('jobs').some(j => j.department_id === depId);
  }
  // Delete only if never used; otherwise deactivate. General can do neither. People must be moved before a deactivate.
  function canDeleteDepartment(depId) {
    const d = S().getById('departments', depId);
    if (!d) return fail('Department not found.');
    if (d.is_system) return fail('General (company) is built in. It cannot be deleted.');
    if (departmentInUse(depId)) return fail(`${d.name} is used by people, requests or trips. Deactivate it instead.`);
    return { ok: true };
  }
  function deactivateDepartment(depId, actor) {
    const d = S().getById('departments', depId);
    if (!d) return fail('Department not found.');
    if (!actor || actor.kind !== 'admin') return fail('Only an administrator can change departments.');
    if (d.is_system) return fail('General (company) is built in. It cannot be deactivated.');
    const people = S().peek('users').filter(u => u.department_id === depId && u.status === 'Active');
    if (people.length) return fail(`Move the ${people.length} people in ${d.name} to another department first (Move people to…).`);
    S().update('departments', depId, { status: 'Inactive' });
    LOG('Departments', 'Deactivate', `Deactivated ${d.name}`, 'department', depId, []);
    return { ok: true };
  }
  function movePeople(fromId, toId, actor, userIds) {
    const to = S().getById('departments', toId);
    if (!actor || actor.kind !== 'admin') return fail('Only an administrator can move people.');
    if (!to || to.status !== 'Active') return fail('Choose an active department.');
    if (to.is_system) return fail('General (company) is not offered for people.');
    let ids = S().peek('users').filter(u => u.department_id === fromId).map(u => u.id);
    if (Array.isArray(userIds)) {
      const want = new Set(userIds);
      ids = ids.filter(id => want.has(id));
      if (!ids.length) return fail('Choose the people to move.', 'people');
    }
    S().batch(() => ids.forEach(id => S().update('users', id, { department_id: toId, department: to.name })));
    LOG('Departments', 'Move', `Moved ${ids.length} people from ${departmentName(fromId)} to ${to.name}`, 'department', fromId, []);
    return { ok: true, moved: ids.length };
  }
  function uniqueDepartmentName(name, exceptId) {
    const n = String(name || '').trim();
    if (!n) return fail('Enter a department name.', 'name');
    if (S().peek('departments').some(d => d.id !== exceptId && d.name.toLowerCase() === n.toLowerCase())) return fail('A department with this name already exists.', 'name');
    return { ok: true, name: n };
  }
  function createDepartment(name, actor) {
    if (!actor || actor.kind !== 'admin') return fail('Only an administrator can change departments.');
    const u = uniqueDepartmentName(name);
    if (!u.ok) return u;
    const d = S().create('departments', { name: u.name, status: 'Active', is_system: false, notes: '' }, 'DEP');
    LOG('Departments', 'Create', `Added department ${d.name}`, 'department', d.id, []);
    return { ok: true, department: d };
  }
  function renameDepartment(depId, name, actor) {
    if (!actor || actor.kind !== 'admin') return fail('Only an administrator can change departments.');
    const d = S().getById('departments', depId);
    if (!d) return fail('Department not found.');
    if (d.is_system) return fail('General (company) is built in. It cannot be renamed.');
    const u = uniqueDepartmentName(name, depId);
    if (!u.ok) return u;
    S().batch(() => {
      S().update('departments', depId, { name: u.name });
      S().peek('users').filter(x => x.department_id === depId).forEach(x => S().update('users', x.id, { department: u.name }));
    });
    LOG('Departments', 'Rename', `Renamed ${d.name} to ${u.name}`, 'department', depId, [{ field: 'Name', previous: d.name, updated: u.name }]);
    return { ok: true, department: S().getById('departments', depId) };
  }
  function activateDepartment(depId, actor) {
    if (!actor || actor.kind !== 'admin') return fail('Only an administrator can change departments.');
    const d = S().getById('departments', depId);
    if (!d) return fail('Department not found.');
    if (d.is_system) return fail('General (company) is built in.');
    S().update('departments', depId, { status: 'Active' });
    LOG('Departments', 'Activate', `Activated ${d.name}`, 'department', depId, []);
    return { ok: true };
  }
  function deleteDepartment(depId, actor) {
    if (!actor || actor.kind !== 'admin') return fail('Only an administrator can change departments.');
    const gate = canDeleteDepartment(depId);
    if (!gate.ok) return gate;
    const d = S().getById('departments', depId);
    S().remove('departments', depId);
    LOG('Departments', 'Delete', `Deleted ${d.name}`, 'department', depId, []);
    return { ok: true };
  }

  // Role permission AND the user's own switches, exactly like the app's FieldService.can. Administrators can do everything.
  function can(actor, perm) {
    if (!actor) return false;
    if (actor.kind === 'admin' || actor.kind === 'system') return true;
    const u = S().getById('users', actor.id);
    if (!u || u.status !== 'Active' || u.app_access === false) return false;
    if (!S().roleCan(u.role, perm)) return false;
    if (perm === 'request_vehicle' && !u.can_request_vehicle) return false;
    if (perm === 'own_transport' && !u.transport_required) return false;
    return true;
  }
  const isPlanner = (actor) => !!actor && (actor.kind === 'admin' || (actor.kind === 'user' && can(actor, 'approve_requests')));
  const isHead = (actor) => !!actor && actor.kind === 'user' && actor.role === 'Department Head';
  function plannerUsers() {
    return S().peek('users').filter(u => u.status === 'Active' && u.app_access !== false && S().roleCan(u.role, 'approve_requests'));
  }
  // The departments an actor may request for: a head only its own; with "Request for any department" any active one, General included.
  function requestDepartments(actor) {
    if (!actor) return [];
    if (actor.kind === 'admin' || can(actor, 'request_any_department')) return departments({ includeGeneral: true });
    if (!can(actor, 'request_vehicle')) return [];
    const u = S().getById('users', actor.id);
    const own = u && u.department_id ? S().getById('departments', u.department_id) : null;
    return own && own.status === 'Active' ? [own] : [];
  }
  function sameDepartment(actor, depId) {
    if (!actor || actor.kind !== 'user' || !depId) return false;
    const u = S().getById('users', actor.id);
    return !!(u && u.department_id === depId);
  }
  // Acting on a request as the requester side: the requester, a head of its department (head and deputy), or an admin.
  function actsForRequester(actor, r) {
    if (!actor || !r) return false;
    if (actor.kind === 'admin') return true;
    if (actor.kind !== 'user') return false;
    if (r.requester_id === actor.id || r.created_by_user_id === actor.id) return true;
    return isHead(actor) && sameDepartment(actor, r.department_id);
  }
  // Requests an actor sees: planners and admins all; a head its department's; anyone else the ones it made.
  function requestsFor(actor) {
    const all = S().peek('vehicleRequests');
    let list;
    if (isPlanner(actor)) list = all;
    else if (isHead(actor)) { const u = S().getById('users', actor.id); list = all.filter(r => r.department_id === (u && u.department_id)); }
    else list = all.filter(r => actor && (r.requester_id === actor.id || r.created_by_user_id === actor.id));
    return list.map(r => ({ ...r })).sort((a, b) => (b._created_seq || 0) - (a._created_seq || 0));
  }
  function tasksOfRequest(requestId) {
    return S().peek('jobTasks').filter(t => t.request_id === requestId).map(t => ({ ...t })).sort((a, b) => (a.request_sequence || a.sequence || 0) - (b.request_sequence || b.sequence || 0));
  }
  function tasksOfTrip(jobId) {
    return S().peek('jobTasks').filter(t => t.job_id === jobId).map(t => ({ ...t })).sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  }
  function taskDepartmentId(t) {
    if (t.request_id) { const r = S().getById('vehicleRequests', t.request_id); if (r) return r.department_id; }
    const j = t.job_id ? S().getById('jobs', t.job_id) : null;
    return j ? j.department_id : null;
  }
  // Decision 12: on a shared trip a department head sees its own department's tasks in full, other tasks as place and department only.
  function taskView(task, actor) {
    const depId = taskDepartmentId(task);
    const base = { id: task.id, job_id: task.job_id, sequence: task.sequence, location_id: task.location_id, place: locName(task.location_id), department_id: depId, department: departmentName(depId) };
    const full = !isHead(actor) || sameDepartment(actor, depId);
    if (!full) return { ...base, restricted: true };
    return { ...task, ...base, activity_label: ACTIVITIES[task.activity] || task.instructions || '', outcome_label: task.outcome ? OUTCOMES[task.outcome] : '', restricted: false };
  }
  function tripView(jobId, actor) {
    const job = S().getById('jobs', jobId);
    if (!job) return null;
    const tasks = tasksOfTrip(jobId).map(t => taskView(t, actor));
    const requestIds = requestIdsOfTrip(job);
    return { job, tasks, requests: requestIds.map(id => S().getById('vehicleRequests', id)).filter(Boolean).map(r => (isHead(actor) && !sameDepartment(actor, r.department_id) ? { id: r.id, department_id: r.department_id, department: departmentName(r.department_id), restricted: true } : r)), outside: outsideBookingForJob(jobId) };
  }

  // ---------------------------------------------------------------- notifications (spec 13)
  function notifyUser(eventKey, userId, title, message, related) {
    if (!userId || !O()) return null;
    return O().notifyEvent(eventKey, { user_id: userId }, title, message, related);
  }
  function notifyDriver(eventKey, driverId, title, message, related) {
    if (!driverId || !O()) return null;
    return O().notifyEvent(eventKey, { driver_id: driverId }, title, message, related);
  }
  function notifyPlanners(eventKey, title, message, related, exceptUserId) {
    return plannerUsers().filter(u => u.id !== exceptUserId).map(u => notifyUser(eventKey, u.id, title, message, related));
  }
  // Every distinct requester of the requests on a trip (and a v1.0 trip's linked request).
  function requestIdsOfTrip(job) {
    const ids = new Set(S().peek('jobTasks').filter(t => t.job_id === job.id && t.request_id).map(t => t.request_id));
    if (job.vehicle_request_id) ids.add(job.vehicle_request_id);
    S().peek('vehicleRequests').filter(r => r.linked_job_id === job.id).forEach(r => ids.add(r.id));
    return [...ids].filter(id => S().getById('vehicleRequests', id));
  }
  function notifyTripRequesters(job, eventKey, title, message, related) {
    const seen = new Set();
    return requestIdsOfTrip(job).map(id => S().getById('vehicleRequests', id)).filter(r => r && r.status !== 'Cancelled' && r.requester_id && !seen.has(r.requester_id) && seen.add(r.requester_id))
      .map(r => notifyUser(eventKey, r.requester_id, title, message, related || { type: 'job', id: job.id }));
  }
  // A trip got another driver or vehicle: the driver who loses it hears it, and every requester on it. `before` is the trip as it was.
  function tellReassigned(before, reason) {
    const job = S().getById('jobs', before.id);
    if (!job || (before.driver_id === job.driver_id && before.vehicle_id === job.vehicle_id)) return;
    const rel = { type: 'job', id: job.id };
    const no = tripNo(job);
    if (before.driver_id && before.driver_id !== job.driver_id) notifyDriver('trip_changed', before.driver_id, `${no} reassigned`, `${no} was reassigned${reason ? `: ${reason}` : ''}`, rel);
    const v = S().getById('vehicles', job.vehicle_id);
    const d = S().getDriverWithUser(job.driver_id);
    notifyTripRequesters(job, 'trip_changed', `${no} changed`, `${no} on ${when(job.planned_start)} is now with ${d ? `${d.full_name}${d.phone ? ` (${d.phone})` : ''}` : 'no driver yet'}${v ? `, ${v.registration_number}` : ''}.`, rel);
  }

  function requestEvent(requestId, at, status, event, by) {
    // The requester reads this history: "(app)" only matters in the office's activity log.
    const plain = (t) => String(t || '').replace(/ \(app\)/g, '');
    event = plain(event); by = plain(by);
    return S().create('requestEvents', { request_id: requestId, time: at.stamp || at, status, event, by: by || 'System' }, 'REV');
  }
  function tripLog(jobId, at, event) { return S().create('jobStatusLogs', { job_id: jobId, time: at.stamp || at, event }, 'JSL'); }
  function requestTimeline(requestId) {
    return S().peek('requestEvents').filter(e => e.request_id === requestId).map(e => ({ ...e })).sort((a, b) => String(a.time).localeCompare(String(b.time)) || (a._created_seq || 0) - (b._created_seq || 0));
  }

  // ---------------------------------------------------------------- numbers
  function nextRequestNumber() {
    let max = 0;
    S().peek('vehicleRequests').forEach(r => [r.id, r.request_number].forEach(v => { const m = String(v || '').match(/^REQ-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); }));
    return `REQ-${String(max + 1).padStart(4, '0')}`;
  }
  function nextTripNumber() {
    let max = 1000;
    S().peek('jobs').forEach(j => [j.trip_number, j.job_number].forEach(v => { const m = String(v || '').match(/^TRP-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); }));
    return `TRP-${max + 1}`;
  }
  function nextJobId() {
    let max = 0;
    S().peek('jobs').forEach(j => { const m = String(j.id || '').match(/^JOB-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
    return `JOB-${String(max + 1).padStart(4, '0')}`;
  }

  // ---------------------------------------------------------------- requests: windows and legacy mirrors
  // The request's time window: Fixed / Emergency = the time ±60 minutes (same day); Flexible = from → needed by.
  function requestWindow(r) {
    if (r.priority === 'Flexible' && r.window_from && r.needed_by) return { from: absMin(r.window_from), to: absMin(r.needed_by) };
    const f = absMin(r.fixed_at || r.requested_start);
    if (f === null) return null;
    const dayStart = Math.floor(f / 1440) * 1440;
    return { from: Math.max(dayStart, f - FIXED_WINDOW_MIN), to: Math.min(dayStart + 1439, f + FIXED_WINDOW_MIN) };
  }
  // v1.0 screens read pickup → drop and requested_start → requested_end; keep them in step with the v1.1 fields.
  function legacyMirrors(r, tasks) {
    const start = r.priority === 'Flexible' ? r.window_from : r.fixed_at;
    const end = r.priority === 'Flexible' ? r.needed_by : (start ? fromAbs(absMin(start) + (r.return_needed && r.return_time ? Math.max(30, tm(r.return_time) - tm(timeOf(start))) : 90)) : null);
    return {
      requested_start: stamp16(start), requested_end: stamp16(end),
      pickup_location_id: tasks.length > 1 ? tasks[0].location_id : r.start_location_id,
      drop_location_id: tasks.length ? tasks[tasks.length - 1].location_id : r.start_location_id
    };
  }
  function priorityOrder(a, b) {
    const p = (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1);
    if (p) return p;
    const ka = a.priority === 'Flexible' ? (a.needed_by || '') : (a.fixed_at || a.requested_start || '');
    const kb = b.priority === 'Flexible' ? (b.needed_by || '') : (b.fixed_at || b.requested_start || '');
    return String(ka).localeCompare(String(kb));
  }
  // The planners' inbox: Emergency first, then Fixed by time, then Flexible by needed-by (spec 4.2).
  function inbox() {
    return S().peek('vehicleRequests').filter(r => ['Pending', 'Change requested'].includes(r.status)).map(r => ({ ...r })).sort(priorityOrder);
  }

  // ---------------------------------------------------------------- requests: create, edit, cancel (spec 4.1, 5)
  // form: { department_id, trip_type_id, priority, fixed_at, window_from, needed_by, start_location_id,
  //         tasks: [{ location_id, activity, description, contact_name, contact_phone }], passengers, passenger_names, goods_items,
  //         vehicle_type_id, outside_self_arrange, return_needed, return_time, purpose, instructions, attachment, copied_from_request_id }
  function validateRequest(form, actor, { editing = null } = {}) {
    const e = {};
    const f = form || {};
    if (!actor) e.form = 'Log in again.';
    else if (actor.kind === 'user' && !can(actor, 'request_vehicle')) e.form = 'You cannot request a vehicle. Ask your administrator.';
    const deps = requestDepartments(actor);
    if (!f.department_id) e.department_id = 'Choose the department.';
    else if (!deps.some(d => d.id === f.department_id) && !(editing && editing.department_id === f.department_id)) e.department_id = isHead(actor) ? 'You can request only for your own department.' : 'Choose one of your departments.';
    const cat = f.trip_type_id ? S().getById('tripTypes', f.trip_type_id) : null;
    if (!cat || cat.status === 'Inactive') e.trip_type_id = 'Choose what the trip is for.';
    if (!PRIORITIES.includes(f.priority)) e.priority = 'Choose the priority.';
    else if (f.priority === 'Emergency' && cat && !cat.is_emergency) e.priority = `${cat.name} cannot be raised as Emergency.`;
    const now = absMin(S().nowTimestamp());
    if (f.priority === 'Fixed' || f.priority === 'Emergency') {
      const a = absMin(f.fixed_at);
      if (a === null) e.fixed_at = 'Choose the date and time.';
      else if (f.priority === 'Fixed' && a < now) e.fixed_at = 'Choose a time from now on.';
    }
    if (f.priority === 'Flexible') {
      const a = absMin(f.window_from); const b = absMin(f.needed_by);
      if (a === null) e.window_from = 'Choose from when.';
      if (b === null) e.needed_by = 'Choose the needed-by time.';
      else if (b < now) e.needed_by = 'Choose a needed-by time from now on.';
      if (a !== null && b !== null && b <= a) e.needed_by = 'Needed by must be after the start of the window.';
    }
    const locOk = (id) => !!(id && S().getById('locations', id));
    if (!locOk(f.start_location_id)) e.start_location_id = 'Choose where to start.';
    const tasks = Array.isArray(f.tasks) ? f.tasks : [];
    if (!tasks.length) e.tasks = 'Add at least one stop.';
    else if (tasks.some(t => !locOk(t.location_id))) e.tasks = 'Choose the place of each stop.';
    else if (tasks.some(t => !ACTIVITIES[t.activity])) e.tasks = 'Choose what to do at each stop.';
    else if (tasks.some(t => norm(t.description).length > 200)) e.tasks = 'Keep what to do under 200 characters.';
    if (cat && cat.classification === 'Goods') {
      const items = f.goods_items || [];
      if (!items.length) e.goods_items = 'Add at least one item.';
      else if (items.some(g => !g.material || !(Number(g.quantity) > 0) || !g.unit)) e.goods_items = 'Each item needs a material, a quantity and a unit.';
    } else if (cat) {
      const n = Number(f.passengers);
      if (!Number.isInteger(n) || n < 1) e.passengers = 'At least 1 passenger.';
    }
    if (f.vehicle_type_id && !S().getById('vehicleTypes', f.vehicle_type_id)) e.vehicle_type_id = 'Choose a vehicle type from the list.';
    if (f.outside_self_arrange) {
      if (!isHead(actor) || !can(actor, 'arrange_outside')) e.outside_self_arrange = 'Only a department head who can arrange outside vehicles can tick this.';
      else if (!f.vehicle_type_id) e.vehicle_type_id = 'Choose the vehicle type your department will book.';
    }
    if (norm(f.purpose).length < 3) e.purpose = 'Say why you need the vehicle.';
    if (norm(f.purpose).length > 200) e.purpose = 'Keep it under 200 characters.';
    if (norm(f.instructions).length > 300) e.instructions = 'Keep it under 300 characters.';
    return e;
  }

  // Flight and hospital travel in their own fields and in the note the driver sees. A sentence already in the note is not
  // repeated; after an edit the sentence of the old flight or hospital leaves the note.
  function travelSentences(x) {
    const num = norm(x.flight_number); const ft = norm(x.flight_time); const hospital = norm(x.hospital_mode);
    return [(num || ft) && `${(`Flight ${num}${ft ? ' at ' + ft : ''}`).replace(/\s+/g, ' ').trim()}.`, hospital && `Hospital: ${hospital}.`].filter(Boolean);
  }
  function composeRequestText(note, now, before) {
    const bits = travelSentences(now);
    let base = norm(note);
    travelSentences(before || {}).filter(x => !bits.includes(x)).forEach(x => { base = base.replace(x, ' ').replace(/ {2,}/g, ' ').trim(); });
    return [...bits.filter(x => !base.includes(x.replace(/\.$/, ''))), base].filter(Boolean).join(' ').trim();
  }

  function createRequest(form, actor, opts) {
    const f = { ...(form || {}) };
    f.instructions = composeRequestText(f.instructions, f);
    const errors = validateRequest(f, actor);
    if (Object.keys(errors).length) return { ok: false, errors, error: errors.form || Object.values(errors)[0] };
    const at = nowAt(opts);
    const cat = S().getById('tripTypes', f.trip_type_id);
    const isGoods = cat.classification === 'Goods';
    const id = nextRequestNumber();
    const requesterId = actor.kind === 'user' ? actor.id : (f.requester_id || null);
    const fixedAt = f.priority === 'Flexible' ? null : stamp16(f.fixed_at || at.stamp);
    const draftTasks = f.tasks.map((t, i) => ({ location_id: t.location_id }));
    const r = {
      id, request_number: id, requester_id: requesterId, created_by_user_id: actor.kind === 'user' ? actor.id : null, created_by: actor.name,
      department_id: f.department_id, trip_type_id: cat.id, priority: f.priority, fixed_at: fixedAt,
      window_from: f.priority === 'Flexible' ? stamp16(f.window_from) : null, needed_by: f.priority === 'Flexible' ? stamp16(f.needed_by) : null,
      start_location_id: f.start_location_id, vehicle_type_id: f.vehicle_type_id || null, outside_self_arrange: !!f.outside_self_arrange,
      planned_at: null, copied_from_request_id: f.copied_from_request_id || null,
      passengers: isGoods ? 0 : Number(f.passengers), passenger_names: isGoods ? '' : norm(f.passenger_names), guest_details: '',
      goods_items: isGoods ? (f.goods_items || []).map(g => ({ material: g.material, custom_material: g.material === 'Other' ? norm(g.custom_material) : '', quantity: Number(g.quantity), unit: g.unit, weight_kg: g.weight_kg === '' || g.weight_kg === undefined || g.weight_kg === null ? null : Number(g.weight_kg) })) : [],
      return_needed: !!f.return_needed, return_time: f.return_needed ? (f.return_time || '') : '', purpose: norm(f.purpose), instructions: norm(f.instructions), attachment: f.attachment || null,
      flight_number: norm(f.flight_number), flight_time: norm(f.flight_time), hospital_mode: norm(f.hospital_mode),
      status: 'Pending', created_at: at.stamp, source: actor.kind === 'admin' ? 'Web' : 'App',
      reviewed_by: '', reviewed_at: null, approval_remarks: '', rejection_reason: '', linked_job_id: null, cancel_reason: '', cancelled_at: null, cancelled_by: '', change_request: null, closed_at: null
    };
    Object.assign(r, legacyMirrors(r, draftTasks));
    let created = null;
    let tasks = [];
    const depName = departmentName(r.department_id);
    S().batch(() => {
      created = S().create('vehicleRequests', r, 'REQ');
      tasks = f.tasks.map((t, i) => createTask({ request_id: id, sequence: i + 1, request_sequence: i + 1, location_id: t.location_id, activity: t.activity, description: norm(t.description), contact_name: norm(t.contact_name), contact_phone: norm(t.contact_phone), planned_time: i === 0 && fixedAt ? timeOf(fixedAt) : (t.planned_time || null) }));
      requestEvent(id, at, 'Pending', `Requested by ${actor.name} (${depName})${r.copied_from_request_id ? `, a copy of ${r.copied_from_request_id}` : ''}`, actor.name);
      const whenTxt = r.priority === 'Flexible' ? `from ${when(r.window_from)}, needed by ${when(r.needed_by)}` : when(r.fixed_at);
      const outside = r.outside_self_arrange ? ` Outside: ${depName} arranges it (${typeName(r.vehicle_type_id)}).` : '';
      if (r.priority === 'Emergency') {
        notifyPlanners('emergency_request', `EMERGENCY ${id}`, `EMERGENCY ${id} from ${depName}: ${cat.name} at ${locName(tasks[0].location_id)} now.`, { type: 'vehicleRequest', id }, actor.id);
        ADMIN_NOTE('EMERGENCY request', `${id} from ${depName}: ${cat.name}, ${locName(r.start_location_id)} → ${locName(tasks[tasks.length - 1].location_id)}, ${whenTxt}.`, 'vehicleRequest', id);
      } else {
        notifyPlanners('request_submitted', `New request ${id}`, `${id} from ${depName}: ${cat.name}, ${r.priority}, ${whenTxt}.${outside}`, { type: 'vehicleRequest', id }, actor.id);
        ADMIN_NOTE('New request', `${id} ${cat.name} from ${depName} (${r.priority}, ${whenTxt}).${outside}`, 'vehicleRequest', id);
      }
      LOG('Vehicle Requests', 'Create', `${actor.name} requested ${id} for ${depName}: ${cat.name}, ${r.priority}, ${whenTxt}`, 'vehicleRequest', id, []);
    });
    return { ok: true, request: S().getById('vehicleRequests', id), tasks };
  }

  const TASK_DEFAULTS = { job_id: null, request_id: null, sequence: 1, request_sequence: null, contact_name: '', contact_phone: '', planned_time: null, reached_at: null, completed_at: null, status: 'Pending',
    outcome: null, outcome_remark: '', outcome_at: null, outcome_photo: null, on_hold: false, cancelled_by_requester_at: null, gps_arrived_at: null, trip_point: null, moved_from_location_id: null };
  function createTask(o) {
    return S().create('jobTasks', { ...TASK_DEFAULTS, instructions: ACTIVITIES[o.activity] || 'Other', description: '', ...o }, 'JTK');
  }
  const typeName = (id) => { const t = id ? S().getById('vehicleTypes', id) : null; return t ? t.name : 'Any'; };

  // A v1.0-shaped request (one pickup → one drop) made by an old screen: give it the v1.1 fields and its one task.
  function adoptLegacyRequest(requestId, actor, opts) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return fail('Request not found.');
    if (S().peek('jobTasks').some(t => t.request_id === r.id)) return { ok: true, request: r };
    const at = nowAt(opts);
    const u = r.requester_id ? S().getById('users', r.requester_id) : null;
    const cat = S().getById('tripTypes', r.trip_type_id);
    const dep = r.department_id || (u && u.department_id) || (generalDepartment() || {}).id || null;
    const activity = cat && cat.classification === 'Goods' ? (/collect/i.test(cat.name) ? 'deliver' : (/purchase/i.test(cat.name) ? 'purchase' : 'deliver')) : 'drop';
    S().batch(() => {
      S().update('vehicleRequests', r.id, {
        department_id: dep, priority: cat && cat.is_emergency ? 'Emergency' : 'Fixed', fixed_at: stamp16(r.requested_start), window_from: null, needed_by: null,
        start_location_id: r.pickup_location_id, vehicle_type_id: null, outside_self_arrange: false, planned_at: null, copied_from_request_id: null,
        passenger_names: r.passenger_names || '', created_by_user_id: r.requester_id || null, change_request: null, closed_at: null, cancelled_at: null, cancelled_by: ''
      });
      createTask({ request_id: r.id, request_sequence: 1, location_id: r.drop_location_id, activity, description: r.purpose || '', planned_time: null });
      requestEvent(r.id, r.created_at || at.stamp, 'Pending', `Requested by ${actor ? actor.name : userName(r.requester_id)} (${departmentName(dep)})`, actor ? actor.name : userName(r.requester_id));
    });
    return { ok: true, request: S().getById('vehicleRequests', r.id) };
  }

  // The v1.0 approve screens (admin Vehicle Requests, app P05) create a one-request trip pickup → drop themselves. This gives
  // that trip and request the v1.1 fields: the request's tasks join the trip (one task at the trip's end = the trip's end point,
  // closed by Finish), the trip gets the department, priority and vehicle mode, and the timeline records the approval.
  function attachLegacyApproval(requestId, jobId, actor, opts) {
    const r0 = S().getById('vehicleRequests', requestId);
    const job = S().getById('jobs', jobId);
    if (!r0 || !job) return fail('Request or trip not found.');
    adoptLegacyRequest(r0.id, null, opts);
    const r = S().getById('vehicleRequests', r0.id);
    const at = nowAt(opts);
    const tasks = tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled');
    const single = tasks.length === 1 && tasks[0].location_id === job.end_location_id;
    const v = job.vehicle_id ? S().getById('vehicles', job.vehicle_id) : null;
    S().batch(() => {
      tasks.forEach((t, i) => S().update('jobTasks', t.id, { job_id: job.id, sequence: i + 1, trip_point: single ? 'end' : null, on_hold: false }));
      S().update('jobs', job.id, { department_id: r.department_id || (generalDepartment() || {}).id || null, priority: r.priority || 'Fixed', vehicle_mode: 'company', vehicle_type_id: v ? v.vehicle_type_id || null : null });
      S().update('vehicleRequests', r.id, { planned_at: job.planned_start, change_request: null });
      requestEvent(r.id, at, 'Approved', `Planned on ${tripNo(job)} for ${when(job.planned_start)} (${S().getDriverName(job.driver_id)}${v ? `, ${v.registration_number}` : ''}) by ${actor ? actor.name : 'the planner'}`, actor ? actor.name : '');
    });
    return { ok: true };
  }
  function addRequestEvent(requestId, status, event, by, opts) { return requestEvent(requestId, nowAt(opts), status, event, by); }

  // The trip that carries a request, and whether it has started.
  function tripsOfRequest(r) {
    const ids = new Set(S().peek('jobTasks').filter(t => t.request_id === r.id && t.job_id).map(t => t.job_id));
    if (r.linked_job_id) ids.add(r.linked_job_id);
    return [...ids].map(id => S().getById('jobs', id)).filter(j => j && j.status !== 'Cancelled');
  }
  const STARTED = (j) => ['On Trip', 'Completed'].includes(j.status);

  // Spec 5, "Change time or details".
  const EDIT_FIELDS = ['priority', 'fixed_at', 'window_from', 'needed_by', 'start_location_id', 'passengers', 'passenger_names', 'goods_items', 'vehicle_type_id', 'purpose', 'instructions', 'return_needed', 'return_time', 'attachment', 'outside_self_arrange', 'flight_number', 'flight_time', 'hospital_mode', 'department_id', 'trip_type_id'];
  const EDIT_KNOWN = new Set([...EDIT_FIELDS, 'tasks', 'requester_id', 'copied_from_request_id']);
  const attachmentName = (v) => (!v ? null : (typeof v === 'string' ? v : (v.name || v.filename || null)));
  function taskSnap(t) {
    return { location_id: t.location_id, activity: t.activity, description: norm(t.description), contact_name: norm(t.contact_name), contact_phone: norm(t.contact_phone) };
  }
  function sameEditValue(k, a, b) {
    if (k === 'fixed_at' || k === 'window_from' || k === 'needed_by') return stamp16(a || '') === stamp16(b || '');
    if (k === 'passengers') return Number(a || 0) === Number(b || 0);
    if (k === 'return_needed' || k === 'outside_self_arrange') return !!a === !!b;
    if (k === 'attachment') return attachmentName(a) === attachmentName(b);
    if (k === 'goods_items') return JSON.stringify(a || []) === JSON.stringify(b || []);
    if (k === 'vehicle_type_id' || k === 'department_id' || k === 'trip_type_id' || k === 'start_location_id') return (a || null) === (b || null);
    if (k === 'tasks') return JSON.stringify((a || []).map(taskSnap)) === JSON.stringify((b || []).map(taskSnap));
    return norm(a) === norm(b);
  }
  function storedEdit(k, v) {
    if (k === 'attachment') return attachmentName(v);
    if (k === 'passengers') return Number(v || 0);
    if (k === 'return_needed' || k === 'outside_self_arrange') return !!v;
    if (k === 'fixed_at' || k === 'window_from' || k === 'needed_by') return v ? stamp16(v) : null;
    if (k === 'vehicle_type_id' || k === 'department_id' || k === 'trip_type_id' || k === 'start_location_id') return v || null;
    if (k === 'goods_items') return v || [];
    return norm(v);
  }
  // An open change is still waiting for the planner. After Keep plan or Plan again the snapshot is history.
  function openChange(r) {
    return r.status === 'Change requested' && r.change_request && !r.change_request.decided;
  }
  function editRequest(requestId, patchIn, actor, opts) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return fail('This request was not found.');
    if (!actsForRequester(actor, r) && !isPlanner(actor)) return fail('You can change only your department\'s requests.');
    if (CLOSED_REQUEST.includes(r.status)) return fail(`This request is ${r.status.toLowerCase()}. Use Request again for a new one.`);
    const trips = tripsOfRequest(r);
    if (r.status === 'In progress' || trips.some(STARTED)) return fail('The driver has started. Phone the production manager, who changes the trip.');
    const unknown = Object.keys(patchIn || {}).filter(k => !EDIT_KNOWN.has(k));
    if (unknown.length) return fail(`This field cannot be changed: ${unknown[0]}.`, unknown[0]);
    if (patchIn && patchIn.requester_id && patchIn.requester_id !== r.requester_id) return fail('You cannot change who the request is for.', 'requester_id');
    const patch = { ...(patchIn || {}) };
    delete patch.requester_id;
    delete patch.copied_from_request_id;
    const at = nowAt(opts);
    const tasksNow = tasksOfRequest(r.id);
    const jobSnaps = tasksNow.map(taskSnap);
    const changing = openChange(r);
    const askedNow = changing && (r.change_request.tasks || (r.change_request.changes && r.change_request.changes.tasks));
    const visibleTasks = (askedNow && askedNow.length) ? askedNow.map(taskSnap) : jobSnaps.map(taskSnap);
    const proposed = {};
    EDIT_FIELDS.forEach(k => { proposed[k] = r[k]; });
    EDIT_FIELDS.forEach(k => { if (patch[k] !== undefined) proposed[k] = patch[k]; });
    if (patch.flight_number !== undefined || patch.flight_time !== undefined || patch.hospital_mode !== undefined) {
      proposed.instructions = composeRequestText(proposed.instructions, proposed, r);
    }
    const proposedTasks = Array.isArray(patch.tasks) ? patch.tasks.map(taskSnap) : visibleTasks.map(taskSnap);
    const sameVisible = EDIT_FIELDS.every(k => sameEditValue(k, proposed[k], r[k])) && sameEditValue('tasks', proposedTasks, visibleTasks);
    if (sameVisible) return fail('Nothing changed.');
    const merged = { ...r, ...proposed, tasks: proposedTasks };
    const errors = validateRequest(merged, actor.kind === 'admin' ? actor : (isHead(actor) || r.requester_id === actor.id ? actor : actorAdmin()), { editing: r });
    delete errors.form;
    if (Object.keys(errors).length) return { ok: false, errors, error: Object.values(errors)[0] };
    const prev = changing ? (r.change_request.previous || {}) : null;
    const baseScalars = {};
    EDIT_FIELDS.forEach(k => { baseScalars[k] = prev && prev[k] !== undefined ? prev[k] : r[k]; });
    const baseTasks = (prev && Array.isArray(prev.tasks)) ? prev.tasks.map(taskSnap) : jobSnaps.map(taskSnap);
    const changes = {};
    EDIT_FIELDS.forEach(k => {
      if (sameEditValue(k, proposed[k], baseScalars[k])) return;
      changes[k] = storedEdit(k, proposed[k]);
    });
    if (!sameEditValue('tasks', proposedTasks, baseTasks)) changes.tasks = proposedTasks.map(taskSnap);
    const stopNames = (list) => (list || []).map(t => locName(t.location_id)).filter(Boolean).join(', ') || '—';
    const fromOf = (k) => baseScalars[k];
    const describe = () => Object.keys(changes).map(k => {
      if (k === 'fixed_at') return `Time ${when(fromOf('fixed_at'))} → ${when(changes.fixed_at)}`;
      if (k === 'needed_by') return `Needed by ${when(changes.needed_by)}`;
      if (k === 'tasks') return `Stops: ${stopNames(baseTasks)} → ${stopNames(changes.tasks)}`;
      if (k === 'goods_items') return 'Goods: changed';
      if (k === 'return_needed' || k === 'outside_self_arrange') return `${fieldWord(k)}: ${changes[k] ? 'yes' : 'no'}`;
      if (k === 'attachment') return `Attachment: ${attachmentName(fromOf('attachment')) || '—'} → ${attachmentName(changes[k]) || '—'}`;
      if (k === 'start_location_id') return `Start: ${locName(fromOf('start_location_id'))} → ${locName(changes[k])}`;
      if (k === 'vehicle_type_id') return `Vehicle type: ${typeName(fromOf('vehicle_type_id'))} → ${typeName(changes[k])}`;
      return `${fieldWord(k)}: ${changes[k] ?? '—'}`;
    }).join(', ') || 'details';
    if (!Object.keys(changes).length) {
      if (!changing) return fail('Nothing changed.');
      const back = { status: 'Approved', change_request: null };
      EDIT_FIELDS.forEach(k => {
        const next = storedEdit(k, baseScalars[k]);
        if (!sameEditValue(k, next, r[k])) back[k] = next;
      });
      S().batch(() => {
        S().update('vehicleRequests', r.id, back);
        const fresh = S().getById('vehicleRequests', r.id);
        S().update('vehicleRequests', r.id, legacyMirrors(fresh, tasksNow));
        tasksNow.forEach(t => S().update('jobTasks', t.id, { on_hold: false }));
        trips.forEach(j => tripLog(j.id, at, `Change taken back by ${actor.name}. The request is as it was approved.`));
        requestEvent(r.id, at, 'Approved', `Change taken back by ${actor.name}. The request is as it was approved.`, actor.name);
        notifyPlanners('request_changed', `${r.id} change taken back`, `${actor.name} took back the change on ${r.id}. The request is as it was approved.`, { type: 'vehicleRequest', id: r.id }, actor.id);
        trips.forEach(j => notifyDriver('trip_changed', j.driver_id, `${tripNo(j)}: change taken back`, `${r.id} is as it was approved.`, { type: 'job', id: j.id }));
        LOG('Vehicle Requests', 'Update', `${actor.name} took back the change on ${r.id}`, 'vehicleRequest', r.id, []);
      });
      return { ok: true, request: S().getById('vehicleRequests', r.id), mode: 'withdrawn' };
    }
    const scalar = {};
    EDIT_FIELDS.forEach(k => {
      const next = storedEdit(k, proposed[k]);
      if (!sameEditValue(k, next, r[k])) scalar[k] = next;
    });
    if (r.status === 'Pending') {
      S().batch(() => {
        S().update('vehicleRequests', r.id, scalar);
        if (changes.tasks) replaceRequestTasks(r.id, changes.tasks);
        const fresh = S().getById('vehicleRequests', r.id);
        S().update('vehicleRequests', r.id, legacyMirrors(fresh, tasksOfRequest(r.id)));
        requestEvent(r.id, at, 'Pending', `Changed by ${actor.name}: ${describe()}`, actor.name);
        LOG('Vehicle Requests', 'Update', `${actor.name} changed ${r.id}: ${describe()}`, 'vehicleRequest', r.id, []);
      });
      return { ok: true, request: S().getById('vehicleRequests', r.id), mode: 'edited' };
    }
    // Approved, or a change already waiting: the difference is always against what was approved.
    const previous = changing ? r.change_request.previous : { ...Object.fromEntries(EDIT_FIELDS.map(k => [k, r[k]])), tasks: jobSnaps.map(t => ({ ...t })) };
    const meta = changing ? r.change_request : { requested_at: at.stamp, by: actor.name, by_user_id: actor.kind === 'user' ? actor.id : null };
    S().batch(() => {
      S().update('vehicleRequests', r.id, {
        ...scalar, status: 'Change requested',
        change_request: { requested_at: meta.requested_at, by: meta.by, by_user_id: meta.by_user_id, changes, tasks: (changes.tasks && changes.tasks.length) ? changes.tasks : null, previous }
      });
      const fresh = S().getById('vehicleRequests', r.id);
      S().update('vehicleRequests', r.id, legacyMirrors(fresh, tasksOfRequest(r.id)));
      tasksNow.forEach(t => S().update('jobTasks', t.id, { on_hold: true }));
      trips.forEach(j => tripLog(j.id, at, `On hold: ${departmentName(r.department_id)} changed ${r.id} (${describe()}). Waiting for the planner.`));
      requestEvent(r.id, at, 'Change requested', `Change asked by ${actor.name}: ${describe()}`, actor.name);
      notifyPlanners('request_changed', `${r.id} changed`, `${departmentName(r.department_id)} changed ${r.id}: ${describe()}. Keep the plan or plan again.`, { type: 'vehicleRequest', id: r.id }, actor.id);
      trips.forEach(j => notifyDriver('trip_changed', j.driver_id, `${tripNo(j)}: a stop is on hold`, `${departmentName(r.department_id)} changed ${r.id}. Its stop is on hold until the production manager decides.`, { type: 'job', id: j.id }));
      ADMIN_NOTE('Request changed after approval', `${r.id} (${departmentName(r.department_id)}): ${describe()}. Keep the plan or plan again.`, 'vehicleRequest', r.id);
      LOG('Vehicle Requests', 'Update', `${actor.name} asked to change ${r.id} after approval: ${describe()}`, 'vehicleRequest', r.id, []);
    });
    return { ok: true, request: S().getById('vehicleRequests', r.id), mode: 'change_requested' };
  }
  function replaceRequestTasks(requestId, tasks) {
    S().peek('jobTasks').filter(t => t.request_id === requestId).map(t => t.id).forEach(id => S().remove('jobTasks', id));
    tasks.forEach((t, i) => createTask({ request_id: requestId, sequence: i + 1, request_sequence: i + 1, location_id: t.location_id, activity: t.activity, description: norm(t.description), contact_name: norm(t.contact_name), contact_phone: norm(t.contact_phone) }));
  }

  // Spec 5, "Cancel".
  function cancelRequest(requestId, reason, actor, opts) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return fail('This request was not found.');
    if (!actsForRequester(actor, r) && !isPlanner(actor)) return fail('You can cancel only your department\'s requests.');
    if (CLOSED_REQUEST.includes(r.status)) return fail(`This request is already ${r.status.toLowerCase()}.`);
    const why = norm(reason);
    if (!why) return fail('Say why you cancel.', 'reason');
    const at = nowAt(opts);
    const dep = departmentName(r.department_id);
    const trips = tripsOfRequest(r);
    const onRoad = trips.filter(j => j.status === 'On Trip');
    const tasks = tasksOfRequest(r.id);
    const result = { ok: true, mode: r.status === 'Pending' ? 'pending' : (onRoad.length ? 'in_progress' : 'approved'), tripsCancelled: [] };
    S().batch(() => {
      S().update('vehicleRequests', r.id, { status: 'Cancelled', cancel_reason: why, cancelled_at: at.stamp, cancelled_by: actor.name, closed_at: at.stamp });
      if (result.mode === 'in_progress') {
        // The trip carries on; this request's open tasks close as "Cancelled by requester"; urgent push.
        tasks.filter(t => !t.outcome && t.status !== 'Cancelled').forEach(t => {
          S().update('jobTasks', t.id, { status: 'Cancelled', cancelled_by_requester_at: at.stamp, on_hold: false });
          const j = t.job_id ? S().getById('jobs', t.job_id) : null;
          const what = `${(ACTIVITIES[t.activity] || 'task').toLowerCase()} at ${locName(t.location_id)}`;
          if (j) {
            tripLog(j.id, at, `${dep} cancelled ${r.id}: skip the ${what} (${why})`);
            notifyDriver('task_cancelled_by_requester', j.driver_id, `URGENT: ${dep} cancelled`, `${dep} cancelled: skip the ${what}.`, { type: 'job', id: j.id });
          }
          notifyPlanners('task_cancelled_by_requester', `${dep} cancelled during ${j ? tripNo(j) : 'the trip'}`, `${dep} cancelled: skip the ${what}. Reason: ${why}`, { type: 'vehicleRequest', id: r.id }, actor.id);
          adminNoteOnce('Task cancelled by requester', `${dep} cancelled ${r.id}: skip the ${what}. Reason: ${why}`, 'vehicleRequest', r.id);
        });
      } else {
        // Pending, or approved and not started: immediate. Tasks leave the trip; an empty trip is cancelled.
        tasks.forEach(t => S().update('jobTasks', t.id, { status: 'Cancelled', cancelled_by_requester_at: at.stamp, on_hold: false, removed_from_job_id: t.job_id || null, job_id: null }));
        trips.forEach(j => {
          const left = S().peek('jobTasks').filter(t => t.job_id === j.id && t.status !== 'Cancelled');
          const otherRequests = requestIdsOfTrip(j).filter(id => id !== r.id && !['Cancelled', 'Rejected'].includes((S().getById('vehicleRequests', id) || {}).status));
          if (!otherRequests.length && (!left.length || j.source_type === 'Vehicle Request')) {
            const update = { status: 'Cancelled', cancel_reason: `Request cancelled: ${why}` };
            S().update('jobs', j.id, update);
            tripLog(j.id, at, `Cancelled because request ${r.id} was cancelled by ${dep}: ${why}`); // v1.0 wording + the department
            if (j.vehicle_mode === 'outside') cancelBookingRecord(j.id, `Request cancelled: ${why}`, at);
            else notifyDriver('trip_cancelled', j.driver_id, `${tripNo(j)} cancelled`, `${tripNo(j)} is cancelled: ${dep} cancelled ${r.id} (${why}).`, { type: 'job', id: j.id });
            result.tripsCancelled.push(j.id);
          } else {
            tripLog(j.id, at, `${dep} cancelled ${r.id}: its stop left the trip (${why})`);
            refreshTripDepartment(j.id, r.id);
            notifyDriver('request_cancelled', j.driver_id, `${tripNo(j)} changed`, `${dep} cancelled ${r.id}: skip the stop at ${tasks.map(t => locName(t.location_id)).join(', ')}.`, { type: 'job', id: j.id });
          }
        });
        if (r.status !== 'Pending' || trips.length) notifyPlanners('request_cancelled', `${r.id} cancelled`, endSentence(`${dep} cancelled ${r.id}: ${why}${result.tripsCancelled.length ? ` (${result.tripsCancelled.map(id => tripNo(S().getById('jobs', id))).join(', ')} cancelled)` : ''}`), { type: 'vehicleRequest', id: r.id }, actor.id);
        else notifyPlanners('request_cancelled', `${r.id} cancelled`, endSentence(`${dep} cancelled ${r.id} before it was planned: ${why}`), { type: 'vehicleRequest', id: r.id }, actor.id);
      }
      requestEvent(r.id, at, 'Cancelled', `Cancelled by ${actor.name}: ${why}`, actor.name);
      ADMIN_NOTE('Vehicle request cancelled', `${r.id} cancelled by ${actor.name} (${dep}): ${why}`, 'vehicleRequest', r.id);
      LOG('Vehicle Requests', 'Cancel', `${actor.name} cancelled ${r.id}: ${why}`, 'vehicleRequest', r.id, []);
    });
    return { ...result, request: S().getById('vehicleRequests', r.id) };
  }

  // ---------------------------------------------------------------- planning (spec 4.2, 7, 8)
  function requireRequests(ids, statuses) {
    const list = (ids || []).map(id => S().getById('vehicleRequests', id));
    if (!list.length || list.some(r => !r)) return { error: fail('Choose the requests to plan.') };
    const bad = list.find(r => !statuses.includes(r.status));
    if (bad) return { error: fail(`${bad.id} is ${bad.status.toLowerCase()}.`) };
    return { list };
  }
  function highestPriority(list) { return [...list].sort((a, b) => (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1))[0].priority || 'Fixed'; }
  function tripDepartment(list) { const deps = [...new Set(list.map(r => r.department_id))]; return deps.length === 1 ? deps[0] : (generalDepartment() || {}).id || null; }
  function vehicleTypeIsOutsideOnly(id) { const t = id ? S().getById('vehicleTypes', id) : null; return !!(t && t.outside_only); }
  function coord(locId) { const l = locId ? S().getById('locations', locId) : null; return l && Number.isFinite(Number(l.latitude)) && Number.isFinite(Number(l.longitude)) && l.latitude !== null && l.longitude !== null ? [Number(l.latitude), Number(l.longitude)] : null; }
  function kmBetween(aId, bId) {
    if (aId && aId === bId) return 0;
    const a = coord(aId); const b = coord(bId);
    if (!a || !b) return null;
    const R = Math.PI / 180;
    const dLat = (b[0] - a[0]) * R; const dLng = (b[1] - a[1]) * R;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  }
  const travelMin = (km) => Math.round((km / AVG_KMH) * 60);

  // Seats / load warnings and fixed-time lateness, the checks the planner sees (never blocks on its own).
  function planWarnings(vehicleId, list, tasks, plannedStart, startLocId) {
    const w = [];
    const v = vehicleId ? S().getById('vehicles', vehicleId) : null;
    if (v) {
      const pax = list.reduce((a, r) => a + (Number(r.passengers) || 0), 0);
      const kg = list.reduce((a, r) => a + (r.goods_items || []).reduce((x, g) => x + (Number(g.weight_kg) || 0), 0), 0);
      if (pax > (v.passenger_capacity || 0)) w.push(`Only ${v.passenger_capacity || 0} seats for ${pax} passengers.`);
      if (kg && v.load_capacity_kg && kg > v.load_capacity_kg) w.push(`Load ${kg} kg is over the ${v.load_capacity_kg} kg limit.`);
      if (kg && !v.load_capacity_kg) w.push(`${v.registration_number} carries no goods load.`);
    }
    if (plannedStart) timesFor(startLocId || null, tasks, plannedStart).filter(x => x.late).forEach(x => w.push(`${locName(x.location_id)} would be ${x.late} min late for its fixed time ${x.fixed}.`));
    return w;
  }
  // A stop is fixed-time when it is the first stop of a Fixed or Emergency request.
  function isFixedStop(t) {
    if (!t.request_id) return false;
    const r = S().getById('vehicleRequests', t.request_id);
    return !!(r && ['Fixed', 'Emergency'].includes(r.priority) && (t.request_sequence || 1) === 1 && r.fixed_at);
  }
  function fixedTimeOf(t) { const r = S().getById('vehicleRequests', t.request_id); return timeOf(r.fixed_at); }
  // Arrival time of each stop in order from the trip's start (straight-line travel + a stop's service time).
  function timesFor(startLocId, tasks, plannedStart) {
    let clock = absMin(plannedStart);
    let prev = startLocId;
    return tasks.map(t => {
      const km = prev ? (kmBetween(prev, t.location_id) ?? 0) : 0;
      clock += travelMin(km);
      const fixed = isFixedStop(t) ? fixedTimeOf(t) : null;
      let late = 0;
      if (fixed) { const f = Math.floor(clock / 1440) * 1440 + tm(fixed); if (clock < f) clock = f; else late = clock - f; }
      const out = { task_id: t.id, location_id: t.location_id, time: hm(clock % 1440), fixed, late };
      clock += STOP_MINUTES;
      prev = t.location_id;
      return out;
    });
  }

  function checkResources(form, excludeIds) {
    const { vehicleId, driverId, start, end, date } = form;
    const st = tm(start); let en = tm(end);
    if (st === null || en === null) return { error: fail('Choose the start and end time.', 'start_time') };
    if (en <= st) en += 1440;
    const v = S().getById('vehicles', vehicleId);
    if (!v) return { error: fail('Choose a vehicle.', 'vehicle_id') };
    if (vehicleTypeIsOutsideOnly(v.vehicle_type_id)) return { error: fail('This vehicle type is for outside vehicles only.', 'vehicle_id') };
    const ve = S().getVehicleEligibility(vehicleId, date);
    if (!ve.eligible) return { error: fail(`${v.registration_number}: ${ve.reasons.join(', ')}.`, 'vehicle_id') };
    const de = S().getDriverEligibility(driverId, v.licence_category, date);
    if (!S().getById('driverProfiles', driverId)) return { error: fail('Choose a driver.', 'driver_id') };
    if (!de.eligible) return { error: fail(`${S().getDriverName(driverId)}: ${de.reasons.join(', ')}.`, 'driver_id') };
    const conflicts = O().findConflicts({ vehicleId, driverId, date, start: st, end: en, excludeIds: excludeIds || [] });
    return { conflicts, st, en, v };
  }

  // What planNewTrip would write for these requests, without writing it: every stop in order with its time, and the warnings.
  function planPreview(requestIds, form) {
    const f = form || {};
    const list = (requestIds || []).map(id => S().getById('vehicleRequests', id)).filter(Boolean);
    if (!list.length || !f.date || !f.start_time) return { stops: [], warnings: [] };
    const tasks = list.flatMap(r => tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled'));
    const start = list[0].start_location_id || list[0].pickup_location_id;
    const plannedStart = `${f.date}T${f.start_time}`;
    const times = timesFor(start, tasks, plannedStart);
    return {
      start_place: locName(start), start_time: f.start_time,
      stops: tasks.map((t, i) => ({ task_id: t.id, request_id: t.request_id, place: locName(t.location_id), activity: ACTIVITIES[t.activity] || '', time: t.planned_time || times[i].time, fixed: times[i].fixed, late: times[i].late })),
      warnings: f.vehicle_id ? planWarnings(f.vehicle_id, list, tasks, plannedStart, start) : []
    };
  }

  // Outcome 1 (one request) and 3 (Combine: several) → one new company trip.
  // form: { date, start_time, end_time, driver_id, vehicle_id, task_times: {taskId: 'HH:MM'}, remarks, release, allow_conflicts,
  //         end_location_id (default: back to the start) }
  // opts.legacyEndPoint: the v1.0 approve screens: one request, the trip ends at its stop and the stop is the trip's end point.
  function planNewTrip(requestIds, form, actor, opts = {}) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator plans trips.');
    const rq = requireRequests(requestIds, ['Pending', 'Change requested']); if (rq.error) return rq.error;
    const list = rq.list;
    const f = form || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(norm(f.date))) return fail('Choose the date.', 'date');
    const res = checkResources({ vehicleId: f.vehicle_id, driverId: f.driver_id, start: f.start_time, end: f.end_time, date: f.date }, list.flatMap(r => tripsOfRequest(r).map(j => j.id)));
    if (res.error) return res.error;
    if (res.conflicts.length && !f.allow_conflicts) return { ...fail(`Busy: ${res.conflicts.map(c => `${c.ref} ${c.window} (${c.resource.toLowerCase()})`).join(', ')}.`, 'conflicts'), conflicts: res.conflicts };
    const driver = S().getDriverWithUser(f.driver_id);
    const needsRelease = S().isPartTime(driver) && O().getDutyWindow(driver) && O().getDriverStatusAt(f.driver_id, f.date, f.start_time).code === 'production';
    if (needsRelease && !f.release && !opts.legacyEndPoint) return { ...fail(`${driver.full_name} is in production then. Release the driver from production to plan this trip.`, 'release'), needsRelease: true };
    const at = nowAt(opts);
    if (opts.legacyEndPoint && list.length === 1 && !tasksOfRequest(list[0].id).some(t => t.status !== 'Cancelled')) adoptLegacyRequest(list[0].id, actor, opts);
    const fresh = list.map(r => S().getById('vehicleRequests', r.id));
    const tasks = fresh.flatMap(r => tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled'));
    const plannedStart = `${f.date}T${f.start_time}`;
    const startLoc = fresh[0].start_location_id || fresh[0].pickup_location_id;
    const times = timesFor(startLoc, tasks, plannedStart);
    const cat = S().getById('tripTypes', fresh[0].trip_type_id);
    const goods = fresh.flatMap(r => r.goods_items || []);
    const isGoodsRequest = r => (S().getById('tripTypes', r.trip_type_id) || {}).classification === 'Goods';
    // A combined trip carries the passengers of all its passenger requests, also next to goods.
    const pax = fresh.filter(r => !isGoodsRequest(r)).reduce((a, r) => a + (Number(r.passengers) || 0), 0);
    const anyGoods = fresh.some(isGoodsRequest);
    const askedPax = f.passengers === undefined || f.passengers === null || f.passengers === '' ? null : Number(f.passengers);
    const id = nextJobId();
    const no = nextTripNumber();
    const legacyEnd = !!opts.legacyEndPoint && fresh.length === 1 && tasks.length === 1;
    const endLoc = legacyEnd ? tasks[0].location_id : (f.end_location_id || startLoc);
    const endTime = res.en >= 1440 ? `${V().addDaysToDate(f.date, 1)}T${hm(res.en - 1440)}` : `${f.date}T${hm(res.en)}`;
    const emp = fresh[0].requester_id ? S().getById('users', fresh[0].requester_id) : null;
    const flightNo = norm(f.flight_number);
    const flightDt = norm(f.flight_datetime) || (flightNo && norm(f.flight_time) ? `${f.date}T${norm(f.flight_time)}` : '');
    const names = fresh.map(r => r.passenger_names).filter(Boolean).join('; ');
    const job = {
      id, job_number: no, trip_number: no, trip_type_id: fresh[0].trip_type_id, priority: highestPriority(fresh), department_id: tripDepartment(fresh), vehicle_mode: 'company',
      vehicle_type_id: res.v.vehicle_type_id || null, source_type: 'Vehicle Request', vehicle_request_id: fresh[0].id, date: f.date, planned_start: plannedStart, expected_end: endTime,
      revised_end: null, actual_start: null, actual_end: null, vehicle_id: f.vehicle_id, driver_id: f.driver_id, start_location_id: startLoc, end_location_id: endLoc,
      destination_action: 'Complete at Destination', return_location_id: null, status: 'Assigned', passenger_count: fresh.length > 1 || anyGoods || askedPax === null || Number.isNaN(askedPax) ? pax : askedPax,
      passenger_name: names || (legacyEnd && emp ? fullName(emp) : ''), contact_number: legacyEnd && emp ? (emp.phone || '') : '',
      instructions: legacyEnd ? (fresh[0].instructions || fresh[0].purpose || '') : [fresh.map(r => r.instructions).filter(Boolean).join(' '), norm(f.remarks)].filter(Boolean).join(' '),
      attachment: null, created_by: actor.name, cancel_reason: '', vehicle_class: anyGoods ? 'Goods' : (cat ? cat.classification : 'Passenger'),
      flight_number: flightNo, flight_datetime: flightDt, goods_items: goods,
      total_weight_kg: goods.reduce((a, g) => a + (Number(g.weight_kg) || 0), 0), repeat_series_id: null, pod: null
    };
    const warnings = planWarnings(f.vehicle_id, fresh, tasks, plannedStart, startLoc);
    // An Emergency trip reaches the driver as the full-screen alert, however it was planned.
    const emergencyPush = () => notifyDriver('emergency_trip', f.driver_id, `EMERGENCY ${no}`, `EMERGENCY ${no}: ${locName(job.start_location_id)} to ${locName(job.end_location_id)} at ${f.start_time}.`, { type: 'job', id });
    S().batch(() => {
      S().create('jobs', job, 'JOB');
      tasks.forEach((t, i) => S().update('jobTasks', t.id, { job_id: id, sequence: i + 1, planned_time: (f.task_times && f.task_times[t.id]) || t.planned_time || times[i].time, on_hold: false, trip_point: legacyEnd ? 'end' : null }));
      if (needsRelease && f.release) O().createRelease(f.driver_id, f.date, f.start_time, hm(res.en % 1440), `${tripNo(job)} (${fresh.map(r => r.id).join(', ')})`, id);
      if (legacyEnd) tripLog(id, at, `Trip created & assigned via Vehicle Request ${fresh[0].request_number || fresh[0].id} approval by ${actor.name}`);
      else tripLog(id, at, `Planned from ${fresh.map(r => r.id).join(' and ')} by ${actor.name}${fresh.length > 1 ? ' (combined)' : ''}: ${driver.full_name}, ${res.v.registration_number}`);
      const combinedTxt = fresh.length > 1 ? ' with another department\'s task' : '';
      fresh.forEach(r => {
        S().update('vehicleRequests', r.id, { status: 'Approved', reviewed_by: actor.name, reviewed_at: stamp16(at.stamp), planned_at: plannedStart, linked_job_id: r.linked_job_id && r.status === 'Change requested' ? id : (r.linked_job_id || id), approval_remarks: norm(f.remarks), change_request: null });
        requestEvent(r.id, at, 'Approved', `Planned on ${no} for ${when(plannedStart)} (${driver.full_name}, ${res.v.registration_number}) by ${actor.name}`, actor.name);
        const title = `Request ${r.request_number || r.id} approved`;
        const message = legacyEnd
          ? `Your request ${r.request_number || r.id} is approved. Driver ${driver.full_name}${driver.phone ? ` (${driver.phone})` : ''}, vehicle ${res.v.registration_number} ${res.v.make} ${res.v.model}. You can share these details with your guest.`
          : `Planned for ${when(plannedStart)} on ${no}${fresh.length > 1 && departmentsOf(fresh).length > 1 ? combinedTxt : ''}: ${driver.full_name}${driver.phone ? ` (${driver.phone})` : ''}, ${res.v.registration_number} ${res.v.make} ${res.v.model}.`;
        notifyUser('request_approved', r.requester_id, title, message, { type: 'vehicleRequest', id: r.id });
      });
      if (legacyEnd) {
        if (job.priority === 'Emergency') emergencyPush();
        else notifyDriver('trip_assigned', f.driver_id, `Trip ${no}`, `${no}: ${cat ? cat.name : 'Trip'} on ${dayLabel(f.date)} at ${f.start_time}.`, { type: 'job', id });
        adminNoteOnce('Vehicle request approved', `${fresh[0].request_number || fresh[0].id} approved by ${actor.name}. Linked trip ${no} created.`, 'vehicleRequest', fresh[0].id);
        adminNoteOnce('Trip Assigned', `${no} assigned to ${driver.full_name}.`, 'job', id);
        LOG('Vehicle Requests', 'Approve', `Approved ${fresh[0].request_number || fresh[0].id} and created trip ${no}`, 'vehicleRequest', fresh[0].id, [
          { field: 'Status', previous: 'Pending', updated: 'Approved' }, { field: 'Linked Trip', previous: '—', updated: no }
        ]);
      } else {
        if (job.priority === 'Emergency') emergencyPush();
        else notifyDriver('trip_assigned', f.driver_id, `New trip ${no}`, `${no}: ${cat ? cat.name : 'Trip'} on ${when(plannedStart)}. First stop ${locName(tasks[0] ? tasks[0].location_id : endLoc)}.`, { type: 'job', id });
        LOG('Vehicle Requests', 'Approve', `${actor.name} planned ${fresh.map(r => r.id).join(', ')} on ${no} (${driver.full_name}, ${res.v.registration_number})`, 'vehicleRequest', fresh[0].id, []);
      }
    });
    return { ok: true, job: S().getById('jobs', id), warnings, conflicts: res.conflicts };
  }
  const departmentsOf = (list) => [...new Set(list.map(r => r.department_id))];
  // After a request leaves a trip: one department left → that department; several → General (spec 3).
  function refreshTripDepartment(jobId, leavingId) {
    const job = S().getById('jobs', jobId);
    if (!job) return;
    const active = requestIdsOfTrip(job).filter(id => id !== leavingId).map(id => S().getById('vehicleRequests', id)).filter(r => r && !['Cancelled', 'Rejected'].includes(r.status));
    if (!active.length) return;
    const dep = tripDepartment(active);
    const pax = active.reduce((a, r) => a + (Number(r.passengers) || 0), 0);
    if (dep !== job.department_id || pax !== job.passenger_count) S().update('jobs', jobId, { department_id: dep, passenger_count: pax, priority: highestPriority(active) });
  }

  // Outcome 2: the request's tasks join an existing trip; the end time is recalculated and checked.
  function addToTrip(requestId, jobId, actor, opts = {}) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator plans trips.');
    const rq = requireRequests([requestId], ['Pending', 'Change requested']); if (rq.error) return rq.error;
    const r = rq.list[0];
    const job = S().getById('jobs', jobId);
    if (!job || ['Completed', 'Cancelled'].includes(job.status)) return fail('Choose a trip that is not finished.');
    if (job.vehicle_mode === 'outside') return fail('Outside trips cannot take more stops here. Plan it as its own outside trip.');
    const at = nowAt(opts);
    const existing = tasksOfTrip(jobId).filter(t => t.status !== 'Cancelled');
    const adding = tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled');
    const ins = insertionCost(job, existing, adding);
    const extra = travelMin(ins.km) + STOP_MINUTES * adding.length;
    const oldEnd = job.revised_end || job.expected_end;
    const newEnd = fromAbs(absMin(oldEnd) + extra);
    const st = tm(timeOf(job.planned_start)); let en = tm(timeOf(newEnd)) + S().daysBetween(job.date, dateOf(newEnd)) * 1440;
    const conflicts = job.vehicle_id ? O().findConflicts({ vehicleId: job.vehicle_id, driverId: job.driver_id, date: job.date, start: st, end: en, excludeIds: [job.id] }) : [];
    const all = [...requestIdsOfTrip(job).map(id => S().getById('vehicleRequests', id)).filter(Boolean), r];
    const warnings = planWarnings(job.vehicle_id, all, [...existing, ...adding], job.planned_start, job.start_location_id);
    // opts.preview: the same checks and figures, nothing is saved.
    if (opts.preview) return { ok: true, job: { ...job }, conflicts, warnings, new_end: stamp16(newEnd), extra_minutes: extra, extra_km: Math.round(ins.km * 10) / 10 };
    if (conflicts.length && !opts.allow_conflicts) return { ...fail(`Busy after the change: ${conflicts.map(c => `${c.ref} ${c.window}`).join(', ')}.`, 'conflicts'), conflicts };
    const times = timesFor(job.start_location_id, [...existing, ...adding], job.planned_start);
    S().batch(() => {
      adding.forEach((t, i) => S().update('jobTasks', t.id, { job_id: job.id, sequence: existing.length + i + 1, planned_time: t.planned_time || times[existing.length + i].time, on_hold: false }));
      S().update('jobs', job.id, { expected_end: stamp16(newEnd), passenger_count: (job.passenger_count || 0) + (Number(r.passengers) || 0), goods_items: [...(job.goods_items || []), ...(r.goods_items || [])],
        total_weight_kg: (job.total_weight_kg || 0) + (r.goods_items || []).reduce((a, g) => a + (Number(g.weight_kg) || 0), 0), department_id: departmentsOf(all).length > 1 ? (generalDepartment() || {}).id : job.department_id,
        priority: highestPriority([{ priority: job.priority }, r]) });
      S().update('vehicleRequests', r.id, { status: 'Approved', reviewed_by: actor.name, reviewed_at: stamp16(at.stamp), planned_at: job.planned_start, linked_job_id: job.id, change_request: null });
      tripLog(job.id, at, `${r.id} (${departmentName(r.department_id)}) added by ${actor.name}: ${adding.map(t => locName(t.location_id)).join(', ')}. New end ${timeOf(newEnd)}.`);
      requestEvent(r.id, at, 'Approved', `Added to ${tripNo(job)} for ${when(job.planned_start)} (${S().getDriverName(job.driver_id)}, ${(S().getById('vehicles', job.vehicle_id) || {}).registration_number || ''}) by ${actor.name}`, actor.name);
      notifyDriver('trip_updated', job.driver_id, `${tripNo(job)} updated`, `Trip updated: new stop added (${adding.map(t => locName(t.location_id)).join(', ')}). New end ${timeOf(newEnd)}.`, { type: 'job', id: job.id });
      const v = S().getById('vehicles', job.vehicle_id);
      notifyUser('request_approved', r.requester_id, `Request ${r.id} approved`, `Planned for ${when(job.planned_start)} on ${tripNo(job)} with other tasks: ${S().getDriverName(job.driver_id)}, ${v ? `${v.registration_number} ${v.make} ${v.model}` : ''}.`, { type: 'vehicleRequest', id: r.id });
      LOG('Vehicle Requests', 'Approve', `${actor.name} added ${r.id} to ${tripNo(job)}`, 'vehicleRequest', r.id, []);
    });
    return { ok: true, job: S().getById('jobs', job.id), warnings, extra_minutes: extra, extra_km: Math.round(ins.km * 10) / 10 };
  }
  // Cheapest place to slot each new stop into the trip's current stops (straight line).
  function insertionCost(job, existing, adding) {
    const pts = [job.start_location_id, ...existing.map(t => t.location_id), job.end_location_id || job.start_location_id];
    let total = 0;
    adding.forEach(t => {
      let best = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = kmBetween(pts[i], t.location_id); const b = kmBetween(t.location_id, pts[i + 1]); const c = kmBetween(pts[i], pts[i + 1]);
        if (a === null || b === null || c === null) continue;
        best = Math.min(best, a + b - c);
      }
      if (best === Infinity) best = 0;
      total += Math.max(0, best);
      pts.splice(pts.length - 1, 0, t.location_id);
    });
    return { km: total };
  }

  // Outcome 4 (way A): an outside vehicle. The planner's choice of arranger is the approval.
  // form: { vehicle_type_id, arranger_user_id (default: the planner), note, date, start_time, end_time }
  function planOutside(requestIds, form, actor, opts = {}) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator approves an outside vehicle.');
    const rq = requireRequests(requestIds, ['Pending', 'Change requested']); if (rq.error) return rq.error;
    const list = rq.list;
    const f = form || {};
    const vt = S().getById('vehicleTypes', f.vehicle_type_id || list[0].vehicle_type_id);
    if (!vt) return fail('Choose the vehicle type needed.', 'vehicle_type_id');
    const arrangerId = f.arranger_user_id || (actor.kind === 'user' ? actor.id : null);
    const arranger = arrangerId ? S().getById('users', arrangerId) : null;
    if (!arranger) return fail('Choose who arranges the vehicle.', 'arranger_user_id');
    if (!['Production Manager', 'Department Head'].includes(arranger.role) || !S().roleCan(arranger.role, 'arrange_outside') || arranger.status !== 'Active') return fail(`${fullName(arranger)} cannot arrange outside vehicles.`, 'arranger_user_id');
    const first = list[0];
    const date = f.date || dateOf(first.fixed_at || first.window_from);
    const start = f.start_time || timeOf(first.fixed_at || first.window_from);
    const at = nowAt(opts);
    const tasks = list.flatMap(r => tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled'));
    const id = nextJobId();
    const no = nextTripNumber();
    const endStamp = f.end_time ? `${date}T${f.end_time}` : fromAbs(absMin(`${date}T${start}`) + 120);
    const goods = list.flatMap(r => r.goods_items || []);
    const job = {
      id, job_number: no, trip_number: no, trip_type_id: first.trip_type_id, priority: highestPriority(list), department_id: tripDepartment(list), vehicle_mode: 'outside', vehicle_type_id: vt.id,
      source_type: 'Vehicle Request', vehicle_request_id: first.id, date, planned_start: `${date}T${start}`, expected_end: stamp16(endStamp), revised_end: null, actual_start: null, actual_end: null,
      vehicle_id: null, driver_id: null, start_location_id: first.start_location_id, end_location_id: tasks.length ? tasks[tasks.length - 1].location_id : first.start_location_id,
      destination_action: 'Complete at Destination', return_location_id: null, status: 'To arrange', passenger_count: list.reduce((a, r) => a + (Number(r.passengers) || 0), 0),
      passenger_name: list.map(r => r.passenger_names).filter(Boolean).join('; '), contact_number: '', instructions: norm(f.note), attachment: null, created_by: actor.name, cancel_reason: '',
      vehicle_class: vt.vehicle_class || 'Goods', flight_number: '', flight_datetime: '', goods_items: goods, total_weight_kg: goods.reduce((a, g) => a + (Number(g.weight_kg) || 0), 0), repeat_series_id: null, pod: null
    };
    const headArranges = arranger.role === 'Department Head' && list.some(r => r.outside_self_arrange && r.department_id === arranger.department_id);
    const dep = departmentName(job.department_id);
    const route = `${locName(job.start_location_id)} → ${locName(job.end_location_id)}`;
    let booking = null;
    S().batch(() => {
      S().create('jobs', job, 'JOB');
      tasks.forEach((t, i) => S().update('jobTasks', t.id, { job_id: id, sequence: i + 1, on_hold: false }));
      booking = S().create('outsideBookings', { id: nextOutsideId(), job_id: id, request_id: first.id, vehicle_type_id: vt.id, arranger_user_id: arranger.id, arranger_is_requester: headArranges,
        approved_by: actor.name, approved_at: at.stamp, status: 'To arrange', supplier: '', vehicle_number: '', driver_name: '', driver_phone: '', cost: null, booked_at: null, booked_by: '',
        done_at: null, outcome: null, outcome_remark: '', cancelled_at: null, cancel_reason: '', note: norm(f.note) }, 'OUT');
      tripLog(id, at, `Approved from ${list.map(r => r.id).join(' and ')} by ${actor.name}: outside ${vt.name}, arranged by ${fullName(arranger)}${arranger.department_id ? ` (${departmentName(arranger.department_id)})` : ''}`);
      list.forEach(r => {
        S().update('vehicleRequests', r.id, { status: 'Approved', reviewed_by: actor.name, reviewed_at: stamp16(at.stamp), planned_at: job.planned_start, linked_job_id: id, change_request: null });
        requestEvent(r.id, at, 'Approved', `Approved with an outside ${vt.name} (${no}), arranged by ${fullName(arranger)}`, actor.name);
        if (r.requester_id !== arranger.id) notifyUser('request_approved', r.requester_id, `Request ${r.id} approved`, endSentence(`Approved with an outside ${vt.name} on ${no}, arranged by ${fullName(arranger)}`), { type: 'vehicleRequest', id: r.id });
      });
      const msg = headArranges ? `Approved: you can book the ${vt.name.toLowerCase()} now. ${route}, ${when(job.planned_start)} (${dep}). ${no}.`
        : `Please arrange 1 ${vt.name.toLowerCase()}: ${route}, ${when(job.planned_start)} (${dep}). ${no}.`;
      notifyUser('outside_to_arrange', arranger.id, headArranges ? `Approved: book the ${vt.name.toLowerCase()}` : `Please arrange 1 ${vt.name.toLowerCase()}`, msg, { type: 'job', id });
      adminNoteOnce('Outside vehicle to arrange', msg, 'job', id);
      LOG('Vehicle Requests', 'Approve', `${actor.name} approved ${list.map(r => r.id).join(', ')} with an outside ${vt.name} (${no}), arranger ${fullName(arranger)}`, 'vehicleRequest', first.id, []);
    });
    return { ok: true, job: S().getById('jobs', id), booking: S().getById('outsideBookings', booking.id) };
  }
  function nextOutsideId() {
    let max = 0;
    S().peek('outsideBookings').forEach(b => { const m = String(b.id || '').match(/^OUT-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
    return `OUT-${String(max + 1).padStart(3, '0')}`;
  }
  // Way B: the head asked to arrange it; Approve confirms the head as the arranger.
  function approveHeadArrangement(requestId, actor, opts = {}) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return fail('This request was not found.');
    if (!r.outside_self_arrange) return fail(`${r.id} did not ask to arrange its own vehicle.`);
    return planOutside([r.id], { vehicle_type_id: r.vehicle_type_id, arranger_user_id: r.requester_id, note: opts.note }, actor, opts);
  }
  // The planner rejects with a reason (Pending only; a change after approval is kept or planned again).
  function rejectRequest(requestId, reason, actor, opts) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator rejects requests.');
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return fail('This request was not found.');
    if (r.status !== 'Pending') return fail(`${r.id} is ${r.status.toLowerCase()}.`);
    const why = norm(reason);
    if (why.length < 3) return fail('Give the reason.', 'reason');
    const at = nowAt(opts);
    S().batch(() => {
      S().update('vehicleRequests', r.id, { status: 'Rejected', rejection_reason: why, reviewed_by: actor.name, reviewed_at: stamp16(at.stamp), closed_at: at.stamp });
      requestEvent(r.id, at, 'Rejected', `Rejected by ${actor.name}: ${why}`, actor.name);
      notifyUser('request_rejected', r.requester_id, `Request ${r.id} not approved`, endSentence(`Your request ${r.id} was not approved: ${why}`), { type: 'vehicleRequest', id: r.id });
      LOG('Vehicle Requests', 'Reject', `${actor.name} rejected ${r.id}: ${why}`, 'vehicleRequest', r.id, []);
    });
    return { ok: true, request: S().getById('vehicleRequests', r.id) };
  }
  // What the requester changed on an approved request, one line per field.
  function changeLines(r) {
    const cr = r.change_request;
    if (!cr || !cr.changes) return [];
    const prev = cr.previous || {};
    const loc = (id) => locName(id) || '—';
    const at = (s) => (s ? when(s) : '—');
    const word = (k) => fieldWord(k);
    return Object.keys(cr.changes).map(k => {
      const a = prev[k];
      const b = cr.changes[k];
      if (k === 'fixed_at' || k === 'window_from' || k === 'needed_by') return `${word(k)}: ${at(a)} → ${at(b)}`;
      if (k === 'start_location_id') return `Start: ${loc(a)} → ${loc(b)}`;
      if (k === 'vehicle_type_id') {
        const tn = (id) => { const t = id ? S().getById('vehicleTypes', id) : null; return t ? t.name : 'Any'; };
        return `Vehicle type: ${tn(a)} → ${tn(b)}`;
      }
      if (k === 'goods_items') return 'Goods were changed';
      if (k === 'tasks') {
        const names = (list) => (list || []).map(t => loc(t.location_id)).filter(n => n && n !== '—').join(', ') || '—';
        return `Stops: ${names(a)} → ${names(b)}`;
      }
      if (k === 'attachment') {
        const name = (v) => (!v ? '—' : (typeof v === 'object' ? (v.name || v.filename || 'file') : v));
        return `Attachment: ${name(a)} → ${name(b)}`;
      }
      if (k === 'return_needed' || k === 'outside_self_arrange') return `${word(k)}: ${a ? 'yes' : 'no'} → ${b ? 'yes' : 'no'}`;
      return `${word(k)}: ${a || '—'} → ${b || '—'}`;
    });
  }
  // After a Change requested: keep the plan with the new time (one tap, if the conflict check passes) ...
  function keepPlan(requestId, actor, opts = {}) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator decides.');
    const r = S().getById('vehicleRequests', requestId);
    if (!r || r.status !== 'Change requested') return fail('There is no change to decide.');
    const ch = (r.change_request && r.change_request.changes) || {};
    if (ch.tasks) return fail('The stops changed. Plan again.');
    if (ch.vehicle_type_id !== undefined) return fail('The vehicle type changed. Plan again.');
    if (ch.goods_items) return fail('The load changed. Plan again.');
    const trips = tripsOfRequest(r).filter(j => !['Completed', 'Cancelled'].includes(j.status));
    if (!trips.length) return fail('The trip is over. Plan again.');
    if (ch.passengers !== undefined) {
      for (const j of trips) {
        const v = j.vehicle_id ? S().getById('vehicles', j.vehicle_id) : null;
        if (!v) continue;
        const pax = requestIdsOfTrip(j).reduce((sum, id) => {
          const rr = S().getById('vehicleRequests', id);
          if (!rr || ['Cancelled', 'Rejected'].includes(rr.status)) return sum;
          return sum + (id === r.id ? Number(ch.passengers) : (Number(rr.passengers) || 0));
        }, 0);
        if (pax > (v.passenger_capacity || 0)) return fail(`Only ${v.passenger_capacity || 0} seats for ${pax} passengers. Plan again.`);
      }
    }
    const prev = (r.change_request && r.change_request.previous) || {};
    const oldT = absMin(prev.fixed_at || prev.window_from || r.fixed_at); const newT = absMin(r.fixed_at || r.window_from);
    const delta = oldT !== null && newT !== null ? newT - oldT : 0;
    const at = nowAt(opts);
    const plans = [];
    for (const j of trips) {
      const onlyThis = requestIdsOfTrip(j).every(id => id === r.id);
      if (onlyThis && delta && j.status !== 'On Trip') {
        const s = absMin(j.planned_start) + delta; const e = absMin(j.revised_end || j.expected_end) + delta;
        const date = dateOf(fromAbs(s));
        const st = s - S().daysBetween('2026-01-01', date) * 1440; const en = e - S().daysBetween('2026-01-01', date) * 1440;
        const conflicts = j.vehicle_id ? O().findConflicts({ vehicleId: j.vehicle_id, driverId: j.driver_id, date, start: st, end: en, excludeIds: [j.id] }) : [];
        if (conflicts.length && !opts.allow_conflicts) return { ...fail(`The new time clashes with ${conflicts.map(c => `${c.ref} ${c.window}`).join(', ')}. Plan again.`, 'conflicts'), conflicts };
        plans.push({ j, patch: { date, planned_start: fromAbs(s), expected_end: fromAbs(e), revised_end: null } });
      } else plans.push({ j, patch: null });
    }
    S().batch(() => {
      plans.forEach(({ j, patch }) => {
        if (patch) S().update('jobs', j.id, patch);
        tasksOfRequest(r.id).forEach(t => S().update('jobTasks', t.id, { on_hold: false, planned_time: delta && t.planned_time && t.job_id === j.id ? hm(((tm(t.planned_time) + delta) % 1440 + 1440) % 1440) : t.planned_time }));
        tripLog(j.id, at, `${actor.name} kept the plan for ${r.id} with the new time${patch ? ` (${timeOf(patch.planned_start)})` : ''}`);
        notifyDriver('trip_changed', j.driver_id, `${tripNo(j)} changed`, `${tripNo(j)}: ${r.id} goes ahead at the new time${patch ? ` ${when(patch.planned_start)}` : ''}.`, { type: 'job', id: j.id });
      });
      S().update('vehicleRequests', r.id, { status: trips.some(j => j.status === 'On Trip') ? 'In progress' : 'Approved', change_request: { ...r.change_request, decided: 'kept', decided_by: actor.name, decided_at: at.stamp }, planned_at: plans[0] && plans[0].patch ? plans[0].patch.planned_start : r.planned_at });
      requestEvent(r.id, at, 'Approved', `Plan kept with the new time by ${actor.name}`, actor.name);
      notifyUser('request_approved', r.requester_id, `${r.id}: plan kept`, `${r.id} goes ahead with the new time.`, { type: 'vehicleRequest', id: r.id });
      LOG('Vehicle Requests', 'Approve', `${actor.name} kept the plan for ${r.id} after the requester's change`, 'vehicleRequest', r.id, []);
    });
    return { ok: true, request: S().getById('vehicleRequests', r.id) };
  }
  // ... or plan again: the tasks leave the trip and the request is back in the inbox.
  function planAgain(requestId, actor, opts = {}) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator decides.');
    const r = S().getById('vehicleRequests', requestId);
    if (!r || r.status !== 'Change requested') return fail('There is no change to decide.');
    const at = nowAt(opts);
    const trips = tripsOfRequest(r);
    const asked = (r.change_request && (r.change_request.tasks || (r.change_request.changes && r.change_request.changes.tasks))) || null;
    S().batch(() => {
      if (asked && asked.length) replaceRequestTasks(r.id, asked);
      tasksOfRequest(r.id).forEach(t => S().update('jobTasks', t.id, { job_id: null, on_hold: false, removed_from_job_id: t.job_id || null }));
      trips.filter(j => j.status !== 'Completed').forEach(j => {
        const left = S().peek('jobTasks').filter(t => t.job_id === j.id && t.status !== 'Cancelled');
        const others = requestIdsOfTrip(j).filter(id => id !== r.id && !['Cancelled', 'Rejected'].includes((S().getById('vehicleRequests', id) || {}).status));
        // The trip's own request pointer would keep this request on the trip after its stops leave.
        const handOff = j.vehicle_request_id === r.id ? { vehicle_request_id: others[0] || null } : {};
        if (!others.length && j.status !== 'On Trip' && (!left.length || j.source_type === 'Vehicle Request')) {
          S().update('jobs', j.id, { status: 'Cancelled', cancel_reason: `${r.id} changed and is planned again`, ...handOff });
          tripLog(j.id, at, `Cancelled by ${actor.name}: ${r.id} changed and is planned again`);
          notifyDriver('trip_cancelled', j.driver_id, `${tripNo(j)} cancelled`, `${tripNo(j)} is cancelled: ${r.id} changed and will be planned again.`, { type: 'job', id: j.id });
        } else {
          if (handOff.vehicle_request_id !== undefined) S().update('jobs', j.id, handOff);
          tripLog(j.id, at, `${r.id} left the trip to be planned again (${actor.name})`);
          refreshTripDepartment(j.id, r.id);
          notifyDriver('trip_changed', j.driver_id, `${tripNo(j)} changed`, `${r.id}'s stop left ${tripNo(j)}.`, { type: 'job', id: j.id });
        }
      });
      const fresh = S().getById('vehicleRequests', r.id);
      S().update('vehicleRequests', r.id, { status: 'Pending', linked_job_id: null, planned_at: null, change_request: { ...r.change_request, decided: 'plan_again', decided_by: actor.name, decided_at: at.stamp }, ...legacyMirrors(fresh, tasksOfRequest(r.id)) });
      requestEvent(r.id, at, 'Pending', `Back to planning after the change (${actor.name})`, actor.name);
      LOG('Vehicle Requests', 'Update', `${actor.name} sent ${r.id} back to planning after the requester's change`, 'vehicleRequest', r.id, []);
    });
    return { ok: true, request: S().getById('vehicleRequests', r.id) };
  }

  // ---------------------------------------------------------------- Can go with, Suggest order, driver's day (spec 7)
  function pointsOfTrip(job) {
    const tasks = S().peek('jobTasks').filter(t => t.job_id === job.id && t.status !== 'Cancelled').map(t => ({ location_id: t.location_id, time: t.planned_time }));
    const pickups = S().peek('jobPickupPoints').filter(p => p.job_id === job.id).map(p => ({ location_id: p.location_id, time: p.planned_time }));
    const pts = [...pickups, ...tasks];
    if (job.end_location_id && job.end_location_id !== job.start_location_id && !pts.some(p => p.location_id === job.end_location_id)) pts.push({ location_id: job.end_location_id, time: null });
    return pts;
  }
  function closestPair(aLocs, bLocs, nearby) {
    let best = null;
    aLocs.forEach(a => bLocs.forEach(b => {
      const d = kmBetween(a.location_id, b.location_id);
      if (d === null || d > nearby) return;
      if (!best || d < best.km) best = { km: d, a, b };
    }));
    return best;
  }
  // "Can go with" for a request: planned trips (not started) and other pending requests nearby and inside its window.
  function canGoWith(requestId, opts = {}) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return { trips: [], requests: [] };
    const nearby = Number(setting('nearby_km', 3));
    const win = requestWindow(r);
    const mine = tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled').map(t => ({ location_id: t.location_id }));
    if (!win || !mine.length) return { trips: [], requests: [] };
    const trips = S().peek('jobs').filter(j => ['Assigned', 'Unassigned', 'Planned'].includes(j.status) && j.vehicle_mode !== 'outside' && !tasksOfRequest(r.id).some(t => t.job_id === j.id)).map(j => {
      const pts = pointsOfTrip(j);
      const tripFrom = absMin(j.planned_start); const tripTo = absMin(j.revised_end || j.expected_end);
      const inWin = pts.filter(p => {
        if (p.time) { const m = S().daysBetween('2026-01-01', j.date) * 1440 + tm(p.time); return m >= win.from && m <= win.to; }
        return tripFrom <= win.to && tripTo >= win.from;
      });
      const pair = closestPair(mine, inWin, nearby);
      if (!pair) return null;
      const ins = insertionCost(j, tasksOfTrip(j.id).filter(t => t.status !== 'Cancelled'), tasksOfRequest(r.id));
      const v = j.vehicle_id ? S().getById('vehicles', j.vehicle_id) : null;
      return { kind: 'trip', job_id: j.id, trip_number: tripNo(j), driver: S().getDriverName(j.driver_id), vehicle: v ? v.registration_number : '', time: `${when(j.planned_start)}–${timeOf(j.revised_end || j.expected_end)}`,
        place: locName(pair.b.location_id), km: Math.round(pair.km * 10) / 10, extra_km: Math.round(ins.km * 10) / 10, extra_minutes: travelMin(ins.km) + STOP_MINUTES * mine.length,
        text: `${tripNo(j)} ${S().getDriverName(j.driver_id)}, ${v ? v.registration_number : ''}, ${when(j.planned_start)}, ${locName(pair.b.location_id)}, ${pair.km === 0 ? 'same place' : `${(Math.round(pair.km * 10) / 10).toFixed(1)} km away`}, adds about ${travelMin(ins.km) + STOP_MINUTES * mine.length} min and ${(Math.round(ins.km * 10) / 10).toFixed(1)} km` };
    }).filter(Boolean).sort((a, b) => a.km - b.km);
    const requests = S().peek('vehicleRequests').filter(o => o.id !== r.id && o.status === 'Pending').map(o => {
      const ow = requestWindow(o);
      if (!ow || ow.from > win.to || ow.to < win.from) return null;
      const pair = closestPair(mine, tasksOfRequest(o.id).filter(t => t.status !== 'Cancelled').map(t => ({ location_id: t.location_id })), nearby);
      if (!pair) return null;
      const cat = S().getById('tripTypes', o.trip_type_id);
      const t0 = tasksOfRequest(o.id)[0];
      const whenTxt = o.priority === 'Flexible' ? `by ${when(o.needed_by)}` : when(o.fixed_at);
      return { kind: 'request', request_id: o.id, department: departmentName(o.department_id), priority: o.priority, place: locName(pair.b.location_id), km: Math.round(pair.km * 10) / 10,
        text: `${o.id} ${departmentName(o.department_id)}, ${(ACTIVITIES[t0 && t0.activity] || (cat ? cat.name : '')).toLowerCase()}, ${areaOf(pair.b.location_id)}, ${whenTxt}, ${pair.km === 0 ? 'same place' : `${(Math.round(pair.km * 10) / 10).toFixed(1)} km away`}` };
    }).filter(Boolean).sort((a, b) => a.km - b.km);
    return { trips, requests, nearby_km: nearby, window: { from: fromAbs(win.from), to: fromAbs(win.to) } };
  }
  const areaOf = (locId) => { const l = S().getById('locations', locId); if (!l) return ''; const m = String(l.name).match(/,\s*([^,]+)$/) || String(l.address || '').match(/^([^,]+?)(?: Industrial.*)?,/); return m ? m[1].replace(/ Industrial Area.*$/, '') : l.name; };
  // Pending requests that could join a trip (the trip form's "Can go with").
  function requestsForTrip(jobId) {
    const j = S().getById('jobs', jobId);
    if (!j) return [];
    const nearby = Number(setting('nearby_km', 3));
    const pts = pointsOfTrip(j);
    const tripFrom = absMin(j.planned_start); const tripTo = absMin(j.revised_end || j.expected_end);
    return S().peek('vehicleRequests').filter(r => r.status === 'Pending').map(r => {
      const w = requestWindow(r);
      if (!w || w.from > tripTo + FIXED_WINDOW_MIN || w.to < tripFrom - FIXED_WINDOW_MIN) return null;
      const pair = closestPair(tasksOfRequest(r.id).map(t => ({ location_id: t.location_id })), pts, nearby);
      return pair ? { request_id: r.id, department: departmentName(r.department_id), place: locName(pair.a.location_id), km: Math.round(pair.km * 10) / 10 } : null;
    }).filter(Boolean).sort((a, b) => a.km - b.km);
  }

  function activityOf(raw) {
    const s = norm(raw);
    if (ACTIVITIES[s]) return s;
    const map = { Pickup: 'pick_up', 'Pick up': 'pick_up', 'Drop-off': 'drop', Drop: 'drop', Collection: 'collect', Collect: 'collect', Delivery: 'deliver', Deliver: 'deliver', Purchase: 'purchase', Bank: 'bank', Documents: 'documents', Task: 'other', Other: 'other', Start: 'other', Arrival: 'other', End: 'other', 'Pickup & Drop-off': 'other' };
    return map[s] || 'other';
  }
  // Update the trip's stops in place. An existing row keeps its id and every field except sequence, planned time, place and text.
  // A new stop is a v1.1 task (the same shape as createTask). A stop that belongs to a request cannot be removed.
  function saveTripStops(jobId, stops, actor) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator changes the stops.');
    const job = S().getById('jobs', jobId);
    if (!job) return fail('Trip not found.');
    const list = Array.isArray(stops) ? stops : [];
    for (let i = 0; i < list.length; i++) {
      if (!list[i] || !list[i].location_id) return fail(`Choose a place for stop ${i + 1}.`, 'location_id');
    }
    const tasks = S().peek('jobTasks').filter(t => t.job_id === jobId);
    const points = S().peek('jobPickupPoints').filter(p => p.job_id === jobId);
    const required = tasks.filter(t => t.request_id && t.status !== 'Cancelled');
    for (const t of required) {
      if (!list.some(s => s && s.id === t.id)) return fail('A stop that belongs to a request stays on the trip. Cancel the request or plan it again.', 'stops');
    }
    const keptT = new Set();
    const keptP = new Set();
    S().batch(() => {
      list.forEach((s, i) => {
        const seq = i + 1;
        const time = s.planned_time || null;
        const text = s.description != null ? String(s.description) : (s.instructions != null ? String(s.instructions) : '');
        const asPoint = s.kind === 'point' || s.kind === 'pickup';
        const point = s.id ? points.find(p => p.id === s.id) : null;
        const task = s.id ? tasks.find(t => t.id === s.id) : null;
        if (point && (asPoint || !task)) {
          keptP.add(point.id);
          const patch = {};
          if ((point.sequence || 0) !== seq) patch.sequence = seq;
          if ((point.planned_time || '') !== (time || '')) patch.planned_time = time;
          if (point.location_id !== s.location_id) patch.location_id = s.location_id;
          if ((point.instructions || '') !== text) patch.instructions = text;
          if (Object.keys(patch).length) S().update('jobPickupPoints', point.id, patch);
        } else if (task) {
          keptT.add(task.id);
          const patch = {};
          if ((task.sequence || 0) !== seq) patch.sequence = seq;
          if ((task.planned_time || '') !== (time || '')) patch.planned_time = time;
          if (!task.request_id && task.location_id !== s.location_id) patch.location_id = s.location_id;
          if ((task.description || '') !== text) patch.description = text;
          if (Object.keys(patch).length) S().update('jobTasks', task.id, patch);
        } else {
          createTask({ job_id: jobId, sequence: seq, location_id: s.location_id, activity: activityOf(s.activity), description: text, planned_time: time, contact_name: s.contact_name || '', contact_phone: s.contact_phone || '' });
        }
      });
      tasks.forEach(t => { if (!keptT.has(t.id) && !t.request_id) S().remove('jobTasks', t.id); });
      points.forEach(p => { if (!keptP.has(p.id)) S().remove('jobPickupPoints', p.id); });
    });
    return { ok: true, tasks: tasksOfTrip(jobId) };
  }

  // Suggest order: nearest-next from the start; fixed-time stops stay on time. Three or more stops (spec 7).
  // draft: { start_location_id, date, start_time, stops }. suggestOrder(jobId) builds that from the saved trip.
  function suggestOrderDraft(draft) {
    const d = draft || {};
    const stops = (d.stops || []).filter(t => t && t.status !== 'Cancelled' && !t.outcome && !t.trip_point).map((t, i) => ({ ...t, id: t.id || `draft-${i}` }));
    if (stops.length < 3) return { ...fail('Suggest order needs three or more stops.'), stops: stops.length };
    const startId = d.start_location_id;
    const planned = d.planned_start || (d.date && d.start_time ? `${d.date}T${d.start_time}` : '');
    if (!coord(startId) || stops.some(t => !coord(t.location_id))) return fail('Some places have no map position. Put them on the map first.');
    const route = (list) => { let dist = 0; let p = startId; list.forEach(t => { dist += kmBetween(p, t.location_id); p = t.location_id; }); return dist; };
    const before = route(stops);
    const fixed = stops.filter(isFixedStop).sort((a, b) => fixedTimeOf(a).localeCompare(fixedTimeOf(b)));
    let movable = stops.filter(t => !isFixedStop(t));
    const order = [];
    let clock = absMin(planned);
    let here = startId;
    const dayBase = S().daysBetween('2026-01-01', d.date || dateOf(planned)) * 1440;
    while (movable.length || fixed.length) {
      const nextFixed = fixed[0] || null;
      let pick = null;
      if (movable.length) {
        const cand = [...movable].sort((a, b) => kmBetween(here, a.location_id) - kmBetween(here, b.location_id))[0];
        if (!nextFixed) pick = cand;
        else {
          const arriveCand = clock + travelMin(kmBetween(here, cand.location_id)) + STOP_MINUTES;
          const arriveFixed = arriveCand + travelMin(kmBetween(cand.location_id, nextFixed.location_id));
          pick = arriveFixed <= dayBase + tm(fixedTimeOf(nextFixed)) ? cand : null;
        }
      }
      if (!pick) pick = nextFixed;
      if (!pick) break;
      clock += travelMin(kmBetween(here, pick.location_id));
      let late = 0;
      if (isFixedStop(pick)) { const f = dayBase + tm(fixedTimeOf(pick)); if (clock < f) clock = f; else late = clock - f; fixed.shift(); }
      else movable = movable.filter(t => t.id !== pick.id);
      order.push({ task_id: pick.id, location_id: pick.location_id, place: locName(pick.location_id), time: hm(clock - dayBase), fixed: isFixedStop(pick), late });
      clock += STOP_MINUTES;
      here = pick.location_id;
    }
    const after = route(order.map(o => ({ location_id: o.location_id })));
    const kmBefore = Math.round(before * 10) / 10;
    const kmAfter = Math.round(after * 10) / 10;
    const saves = Math.max(0, Math.round(before - after));
    const changed = order.some((o, i) => o.task_id !== stops[i].id);
    const lateBefore = timesFor(startId, stops, planned).filter(x => x.late > 0).map(x => ({ task_id: x.task_id, place: locName(x.location_id), minutes: x.late }));
    let text = 'The current order is already the shortest found.';
    if (changed && lateBefore.length && kmAfter > kmBefore) {
      const bits = lateBefore.map(x => {
        const stop = stops.find(t => t.id === x.task_id);
        return `${x.place} on time (${stop ? fixedTimeOf(stop) : ''})`;
      });
      const who = bits.length === 1 ? bits[0] : `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}`;
      const added = (Math.round((after - before) * 10) / 10).toFixed(1);
      text = `Keeps ${who}. Adds about ${added} km.`;
    } else if (saves > 0) text = `Saves about ${saves} km.`;
    return { ok: true, order, km_before: kmBefore, km_after: kmAfter, saves_km: saves, late_before: lateBefore, text, changed };
  }
  function suggestOrder(jobId) {
    const job = S().getById('jobs', jobId);
    if (!job) return fail('Trip not found.');
    return suggestOrderDraft({
      start_location_id: job.start_location_id, date: job.date, start_time: timeOf(job.planned_start), planned_start: job.planned_start,
      stops: tasksOfTrip(jobId).filter(t => t.status !== 'Cancelled' && !t.outcome && !t.trip_point)
    });
  }
  // The times applyOrder would give this order, without saving it.
  function orderTimes(jobId, taskIds) {
    const job = S().getById('jobs', jobId);
    const tasks = job ? taskIds.map(id => tasksOfTrip(jobId).find(t => t.id === id)).filter(Boolean) : [];
    return tasks.length ? timesFor(job.start_location_id, tasks, job.planned_start).map(x => ({ ...x, place: locName(x.location_id), fixed: !!x.fixed })) : [];
  }
  function applyOrder(jobId, taskIds, actor, opts = {}) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator changes the stop order.');
    const job = S().getById('jobs', jobId);
    if (!job) return fail('Trip not found.');
    const tasks = tasksOfTrip(jobId);
    const open = tasks.filter(t => !t.outcome && t.status !== 'Cancelled' && !t.trip_point);
    if (taskIds.length !== open.length || taskIds.some(id => !open.some(t => t.id === id))) return fail('The order must list every open stop once.');
    const at = nowAt(opts);
    const done = tasks.filter(t => !open.includes(t));
    const ordered = taskIds.map(id => open.find(t => t.id === id));
    const times = timesFor(job.start_location_id, ordered, job.planned_start);
    S().batch(() => {
      ordered.forEach((t, i) => S().update('jobTasks', t.id, { sequence: done.length + i + 1, planned_time: times[i].time }));
      tripLog(job.id, at, `Stop order changed by ${actor.name}: ${ordered.map(t => locName(t.location_id)).join(' → ')}`);
      notifyDriver('trip_updated', job.driver_id, `${tripNo(job)} updated`, `New stop order: ${ordered.map(t => locName(t.location_id)).join(' → ')}.`, { type: 'job', id: job.id });
    });
    return { ok: true, tasks: tasksOfTrip(jobId) };
  }

  // The driver's day strip on the trip form: runs, trips and breaks for one driver and date, each trip with "Add to this trip".
  function driverDay(driverId, date) {
    const d = S().getDriverWithUser(driverId);
    if (!d) return null;
    const items = O().getDriverDuties(driverId, date).filter(x => x.status !== 'Cancelled').map(x => {
      const job = x.kind === 'trip' ? x.job : null;
      const firstTask = job ? tasksOfTrip(job.id).filter(t => t.status !== 'Cancelled')[0] : null;
      const place = job ? locName(firstTask ? firstTask.location_id : job.end_location_id) : '';
      const notStarted = job && job.vehicle_mode !== 'outside' && !job.actual_start && !['On Trip', 'Completed', 'Cancelled', 'Booked', 'To arrange'].includes(x.status);
      return { kind: x.kind, id: x.id, ref: x.ref, title: x.title, start: hm(Math.max(0, x.start)), end: hm(Math.min(1439, x.end)), status: x.status, place,
        can_add: x.kind === 'trip' && !!notStarted, text: x.kind === 'run' ? `staff run ${hm(Math.max(0, x.start))}` : `${x.ref} ${hm(Math.max(0, x.start))}–${hm(Math.min(1439, x.end))} ${place}` };
    });
    breaksOn(driverId, date).forEach(b => items.push({ kind: 'break', id: b.id, ref: b.break_type, title: `${b.break_type} break`, start: timeOf(b.started_at), end: b.ended_at ? timeOf(b.ended_at) : '', status: b.status, place: locName(b.location_id), can_add: false, text: `${b.break_type} ${timeOf(b.started_at)}${b.ended_at ? `–${timeOf(b.ended_at)}` : ''}` }));
    items.sort((a, b) => a.start.localeCompare(b.start));
    return { driver_id: driverId, name: d.full_name, date, items, text: `${d.full_name}, ${dayLabel(date).split(' ')[0]}: ${items.filter(i => i.kind !== 'break').map(i => i.text).join('; ') || 'nothing planned'}` };
  }

  // ---------------------------------------------------------------- Job Done outcomes, closing, Request again (spec 4.3, 4.5)
  function outcomeProblem(outcome, remark) {
    if (!OUTCOMES[outcome]) return fail('Choose Done, Partly done or Not done.', 'outcome');
    if (outcome !== 'done' && norm(remark).length < 3) return fail('Say what was not done, for example "9 of 10 items; the cutter is out of stock".', 'remark');
    if (norm(remark).length > 300) return fail('Keep the remark under 300 characters.', 'remark');
    return null;
  }
  // The core of the driver's Job Done (and the arranger's Mark done): writes the outcome, tells the requester when not done,
  // and closes the request when every task has an outcome. The caller has already checked who may do it.
  function applyTaskOutcome(taskId, input, at, byName) {
    const t = S().getById('jobTasks', taskId);
    if (!t) return fail('This stop was not found.');
    const outcome = (input && input.outcome) || 'done';
    const remark = norm(input && input.remark);
    const p = outcomeProblem(outcome, remark); if (p) return p;
    S().update('jobTasks', t.id, { outcome, outcome_remark: remark, outcome_at: at.stamp, outcome_photo: (input && input.photo) || null, completed_at: at.time, reached_at: t.reached_at || at.time, status: 'Completed', on_hold: false });
    const job = t.job_id ? S().getById('jobs', t.job_id) : null;
    const label = `${ACTIVITIES[t.activity] || t.instructions || 'Task'} at ${locName(t.location_id)}`;
    if (t.request_id) {
      const r = S().getById('vehicleRequests', t.request_id);
      requestEvent(t.request_id, at, r ? r.status : '', `${label}: ${OUTCOMES[outcome].toLowerCase()}${remark ? ` (${remark})` : ''}`, byName);
      // One push to the requester: the remark, plus "Request again" when this task closes the request (spec 4.5).
      const closed = closeRequestIfDone(t.request_id, at, outcome !== 'done');
      if (outcome !== 'done' && r) {
        notifyUser('task_partly_done', r.requester_id, `${job ? tripNo(job) : r.id}: ${label.charAt(0).toLowerCase()}${label.slice(1)} ${OUTCOMES[outcome].toLowerCase()}`,
          `${label} ${OUTCOMES[outcome].toLowerCase()}: ${endSentence(remark)}${closed === 'Partly done' ? ` ${r.id} is closed as Partly done. Use Request again for what is left.` : ''}`, { type: 'vehicleRequest', id: r.id });
        adminNoteOnce(outcome === 'not_done' ? 'Task not done' : 'Task partly done', `${label}: ${endSentence(remark)}`, 'jobTask', t.id);
      }
    }
    return { ok: true, task: S().getById('jobTasks', t.id), label };
  }
  // A request closes when every task has an outcome: Completed, or Partly done if any task was partly done or not done.
  // Completed sends no push of its own (the trip's "completed" push says it). Partly done tells the requester to use Request
  // again, unless the caller is already sending that in its own push (quiet).
  function closeRequestIfDone(requestId, at, quiet) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r || CLOSED_REQUEST.includes(r.status)) return null;
    const tasks = tasksOfRequest(requestId).filter(t => t.status !== 'Cancelled');
    if (!tasks.length || tasks.some(t => !t.outcome)) return null;
    const status = tasks.every(t => t.outcome === 'done') ? 'Completed' : 'Partly done';
    S().update('vehicleRequests', r.id, { status, closed_at: at.stamp || at });
    requestEvent(r.id, at, status, status === 'Completed' ? 'Every task is done' : 'Closed with a task partly done or not done', 'System');
    if (status === 'Partly done' && !quiet) notifyUser('request_closed', r.requester_id, `${r.id} is partly done`, `${r.id} closed as Partly done. Use Request again for what is left.`, { type: 'vehicleRequest', id: r.id });
    return status;
  }
  // When the driver starts: requests on the trip become In progress; any custody of the vehicle ends.
  function onTripStarted(jobId, opts) {
    const job = S().getById('jobs', jobId);
    if (!job) return null;
    const at = nowAt(opts);
    requestIdsOfTrip(job).forEach(id => {
      const r = S().getById('vehicleRequests', id);
      // A change the planner has not decided stays "Change requested": its stop is on hold while the trip runs.
      if (r && r.status === 'Approved') { S().update('vehicleRequests', id, { status: 'In progress' }); requestEvent(id, at, 'In progress', `${tripNo(job)} started (${S().getDriverName(job.driver_id)})`, S().getDriverName(job.driver_id)); }
    });
    vehicleTakenOut(job.vehicle_id, tripNo(job), { at: at.stamp });
    return true;
  }
  // A vehicle that leaves on a trip or a staff run is no longer kept away from base.
  function vehicleTakenOut(vehicleId, ref, opts) {
    if (!vehicleId) return;
    const at = nowAt(opts);
    closeCustody(vehicleId, at, 'Taken out on ' + ref);
    settleBringBack(vehicleId, at);
  }
  // When the driver finishes: the trip's end point gets the finish outcome (default done); a stop with no Job Done is not done.
  // Input: { outcome, remark } for the trip's own end point, { results: { taskId: reason } } for the stops left open.
  function onTripFinished(jobId, input, opts) {
    const job = S().getById('jobs', jobId);
    if (!job) return null;
    const at = nowAt(opts);
    const byName = S().getDriverName(job.driver_id);
    const why = (input && input.results) || {};
    // A stop on hold was never the driver's to do: it leaves the trip, and the planner plans its request again.
    const held = tasksOfTrip(jobId).filter(t => t.on_hold && !t.outcome && t.status !== 'Cancelled');
    held.forEach(t => S().update('jobTasks', t.id, { job_id: null, removed_from_job_id: jobId }));
    [...new Set(held.map(t => t.request_id).filter(Boolean))].forEach(id => {
      const r = S().getById('vehicleRequests', id);
      S().update('vehicleRequests', id, { linked_job_id: null, planned_at: null });
      requestEvent(id, at, r ? r.status : '', `${tripNo(job)} finished without this stop: it was on hold`, 'System');
    });
    if (held.some(t => t.request_id === job.vehicle_request_id)) S().update('jobs', jobId, { vehicle_request_id: (tasksOfTrip(jobId).find(t => t.request_id) || {}).request_id || null });
    tasksOfTrip(jobId).filter(t => !t.outcome && t.status !== 'Cancelled').forEach(t => {
      if (t.trip_point === 'end') applyTaskOutcome(t.id, { outcome: (input && input.outcome) || 'done', remark: input && input.remark }, at, byName);
      else if (t.request_id && (t.completed_at || t.status === 'Completed')) applyTaskOutcome(t.id, { outcome: 'done' }, at, byName); // tapped the v1.0 way
      else if (t.request_id || norm(why[t.id])) applyTaskOutcome(t.id, { outcome: 'not_done', remark: norm(why[t.id]) || 'Trip finished without Job Done for this stop' }, at, byName);
    });
    // v1.0 link without tasks on the trip (a request the old admin screen approved).
    requestIdsOfTrip(S().getById('jobs', jobId)).forEach(id => {
      const r = S().getById('vehicleRequests', id);
      if (!r || r.status === 'Change requested' || CLOSED_REQUEST.includes(r.status)) return;
      const tasks = tasksOfRequest(id).filter(t => t.status !== 'Cancelled');
      if (tasks.length && tasks.every(t => t.job_id === null || t.job_id === undefined)) tasks.forEach(t => S().update('jobTasks', t.id, { job_id: job.id, trip_point: 'end' }));
      tasksOfRequest(id).filter(t => t.job_id === job.id && !t.outcome && t.status !== 'Cancelled').forEach(t => applyTaskOutcome(t.id, { outcome: 'done' }, at, byName));
      if (!tasks.length) { S().update('vehicleRequests', id, { status: 'Completed', closed_at: at.stamp }); requestEvent(id, at, 'Completed', `${tripNo(job)} completed`, 'System'); }
      else closeRequestIfDone(id, at);
    });
    return true;
  }
  // Request again: a copy of the request with only the unfinished tasks. Nothing is planned automatically.
  function requestAgainDraft(requestId, actor) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return fail('This request was not found.');
    if (!actsForRequester(actor, r)) return fail('Only the requesting department can request it again.');
    const left = tasksOfRequest(r.id).filter(t => t.outcome && t.outcome !== 'done');
    if (r.status !== 'Partly done' || !left.length) return fail('Request again is for a request that was partly done.');
    const notes = left.map(t => `${locName(t.location_id)}: ${t.outcome_remark}`).join('; ');
    return {
      ok: true, form: {
        department_id: r.department_id, trip_type_id: r.trip_type_id, priority: r.priority === 'Emergency' ? 'Fixed' : r.priority, fixed_at: null, window_from: null, needed_by: null,
        start_location_id: r.start_location_id, tasks: left.map(t => ({ location_id: t.location_id, activity: t.activity, description: t.description, contact_name: t.contact_name, contact_phone: t.contact_phone })),
        passengers: r.passengers, passenger_names: r.passenger_names, goods_items: r.goods_items, vehicle_type_id: r.vehicle_type_id, outside_self_arrange: r.outside_self_arrange,
        purpose: `Again: ${r.purpose}`.slice(0, 200), instructions: `Left from ${r.id}: ${notes}`.slice(0, 300), copied_from_request_id: r.id
      }
    };
  }

  // ---------------------------------------------------------------- driver change at the site (spec 6)
  // input: { kind: 'move_task' | 'add_stop', task_id, location_id | new_place: {name, address, latitude, longitude, google_place_id, source},
  //          activity (add_stop), what_to_do, note }, opts.online === false → refused.
  function askChange(jobId, input, actor, opts = {}) {
    if (opts.online === false) return fail('No connection: call the office.', 'offline');
    const driverId = actorDriverId(actor);
    const job = S().getById('jobs', jobId);
    if (!job || !driverId || job.driver_id !== driverId) return fail('This trip is not yours.');
    if (job.status !== 'On Trip') return fail('Start the trip first.');
    const f = input || {};
    if (!CHANGE_KINDS[f.kind]) return fail('Choose what changes.', 'kind');
    const task = f.task_id ? S().getById('jobTasks', f.task_id) : null;
    if (f.kind === 'move_task' && (!task || task.job_id !== job.id || task.outcome || task.status === 'Cancelled')) return fail('Choose the stop that moves.', 'task_id');
    if (f.task_id && task && task.job_id !== job.id) return fail('Choose a stop on this trip.', 'task_id');
    const place = f.location_id ? S().getById('locations', f.location_id) : null;
    const np = f.new_place || null;
    if (!place && !(np && norm(np.name) && Number.isFinite(Number(np.latitude)) && Number.isFinite(Number(np.longitude)))) return fail('Choose the place: a saved place, a search result, your location or a pin.', 'place');
    if (norm(f.what_to_do).length < 3) return fail('Say what to do there.', 'what_to_do');
    if (S().peek('tripChangeRequests').some(c => c.job_id === job.id && c.status === 'Waiting')) return fail('A change on this trip is already waiting for an answer.');
    const at = nowAt(opts);
    const req = task && task.request_id ? S().getById('vehicleRequests', task.request_id) : null;
    const answerBy = req && req.requester_id ? 'requester' : 'planners';
    const mins = Number(setting('change_answer_minutes', 10));
    const placeName = place ? place.name : norm(np.name);
    const what = f.kind === 'move_task' ? `the ${(ACTIVITIES[task.activity] || 'task').toLowerCase()} is at another place: ${placeName}` : `add a stop at ${placeName}`;
    const id = nextChangeId();
    const rec = {
      id, job_id: job.id, task_id: task ? task.id : null, request_id: req ? req.id : null, kind: f.kind, location_id: place ? place.id : null,
      new_place: place ? null : { name: norm(np.name), address: norm(np.address), latitude: Number(np.latitude), longitude: Number(np.longitude), google_place_id: np.google_place_id || null, source: np.source || 'pin' },
      activity: f.kind === 'add_stop' ? (ACTIVITIES[f.activity] ? f.activity : 'collect') : null, what_to_do: norm(f.what_to_do), note: norm(f.note),
      requested_by_driver_id: driverId, requested_at: at.stamp, answer_by: answerBy, requester_user_id: req ? req.requester_id : null,
      escalate_at: answerBy === 'requester' ? `${fromAbs(absMin(at.stamp) + mins)}:00` : null, escalated_at: null, status: 'Waiting',
      decided_by: '', decided_by_user_id: null, decided_as: null, decided_at: null, reject_reason: '', created_location_id: null, old_location_id: task ? task.location_id : null, new_task_id: null
    };
    const dname = S().getDriverName(driverId);
    S().batch(() => {
      S().create('tripChangeRequests', rec, 'TCR');
      tripLog(job.id, at, `Driver asked for a change: ${what}.${answerBy === 'requester' ? ` Waiting for ${userName(req.requester_id)} (${departmentName(req.department_id)}) until ${timeOf(rec.escalate_at)}` : ' Waiting for the planners'}`);
      if (req) requestEvent(req.id, at, req.status, `${dname} asks: ${what}`, dname);
      if (answerBy === 'requester') {
        notifyUser('driver_change_asked', req.requester_id, `${dname} asks for a change on ${tripNo(job)}`, `${what[0].toUpperCase()}${what.slice(1)}. ${rec.note ? rec.note + ' ' : ''}Approve or reject by ${timeOf(rec.escalate_at)}.`, { type: 'tripChangeRequest', id });
        notifyPlanners('driver_change_asked', `FYI: ${dname} asks ${departmentName(req.department_id)} for a change on ${tripNo(job)}`, `Waiting for ${userName(req.requester_id)} until ${timeOf(rec.escalate_at)}; after that you can decide.`, { type: 'tripChangeRequest', id });
      } else notifyPlanners('driver_change_asked', `${dname} asks for a change on ${tripNo(job)}`, `${what[0].toUpperCase()}${what.slice(1)}. Approve or reject.`, { type: 'tripChangeRequest', id });
      ADMIN_NOTE('Driver asks for a change', `${dname} on ${tripNo(job)}: ${what}.`, 'tripChangeRequest', id);
      LOG('Trip Sheet', 'Update', `${dname} asked for a change on ${tripNo(job)}: ${what}`, 'job', job.id, []);
    });
    return { ok: true, change: S().getById('tripChangeRequests', id) };
  }
  function nextChangeId() {
    let max = 0;
    S().peek('tripChangeRequests').forEach(c => { const m = String(c.id || '').match(/^TCR-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
    return `TCR-${String(max + 1).padStart(3, '0')}`;
  }
  // Due escalations (no answer within change_answer_minutes): every planner gets "Decide now". Safe to call often.
  function escalateDueChanges(opts) {
    const at = nowAt(opts);
    const now = absMin(at.stamp);
    const due = S().peek('tripChangeRequests').filter(c => c.status === 'Waiting' && c.answer_by === 'requester' && !c.escalated_at && c.escalate_at && absMin(c.escalate_at) <= now).map(c => ({ ...c }));
    if (!due.length) return [];
    S().batch(() => due.forEach(c => {
      const job = S().getById('jobs', c.job_id);
      S().update('tripChangeRequests', c.id, { escalated_at: at.stamp });
      const mins = Number(setting('change_answer_minutes', 10));
      const placeName = c.location_id ? locName(c.location_id) : c.new_place.name;
      notifyPlanners('driver_change_escalated', `Decide now: ${tripNo(job)}`, `No answer from ${userName(c.requester_user_id)} in ${mins} min. Decide now: ${c.kind === 'move_task' ? 'move the stop to' : 'add a stop at'} ${placeName} on ${tripNo(job)}.`, { type: 'tripChangeRequest', id: c.id });
      ADMIN_NOTE('Driver change not answered', `${tripNo(job)}: no answer from ${userName(c.requester_user_id)} in ${mins} min. A planner or an administrator can decide now.`, 'tripChangeRequest', c.id);
      tripLog(c.job_id, at, `No answer from ${userName(c.requester_user_id)} in ${mins} min: the planners decide`);
    }));
    return due.map(c => S().getById('tripChangeRequests', c.id));
  }
  function changeDeciders(c, opts) {
    const now = absMin(nowAt(opts).stamp);
    const escalated = c.answer_by === 'planners' || !!c.escalated_at || (c.escalate_at && absMin(c.escalate_at) <= now);
    return { requester: c.answer_by === 'requester', planners: escalated, escalated };
  }
  function canDecideChange(changeId, actor, opts) {
    const c = S().getById('tripChangeRequests', changeId);
    if (!c || c.status !== 'Waiting') return false;
    const who = changeDeciders(c, opts);
    if (who.requester && actor && actor.kind === 'user') {
      const r = c.request_id ? S().getById('vehicleRequests', c.request_id) : null;
      if (r && actsForRequester(actor, r)) return true;
    }
    return who.planners && isPlanner(actor);
  }
  function decideChange(changeId, approve, reason, actor, opts = {}) {
    const c = S().getById('tripChangeRequests', changeId);
    if (!c) return fail('This change was not found.');
    if (c.status !== 'Waiting') return fail(`This change is already ${c.status.toLowerCase()}.`);
    if (!canDecideChange(changeId, actor, opts)) {
      const who = changeDeciders(c, opts);
      return fail(who.requester && !who.planners ? `${userName(c.requester_user_id)} answers until ${timeOf(c.escalate_at)}. After that a planner can decide.` : 'You cannot decide this change.');
    }
    const why = norm(reason);
    if (!approve && why.length < 3) return fail('Give the reason, so the driver knows what to do.', 'reason');
    const at = nowAt(opts);
    escalateDueChanges(opts);
    const job = S().getById('jobs', c.job_id);
    const req = c.request_id ? S().getById('vehicleRequests', c.request_id) : null;
    const as = req && actsForRequester(actor, req) && actor.kind === 'user' ? 'requester' : (actor.kind === 'admin' ? 'admin' : 'planner');
    const placeName = c.location_id ? locName(c.location_id) : c.new_place.name;
    const what = c.kind === 'move_task' ? `move the stop to ${placeName}` : `add a stop at ${placeName}`;
    let locId = c.location_id;
    let newTaskId = null;
    S().batch(() => {
      if (approve) {
        if (!locId) {
          locId = S().create('locations', { name: c.new_place.name, type: 'Other', short_code: '', alias: '', city: 'Dubai', address: c.new_place.address || '', status: 'Active', notes: `Added from the app (${tripNo(job)}, ${c.id}); check it.`,
            latitude: c.new_place.latitude, longitude: c.new_place.longitude, google_place_id: c.new_place.google_place_id || null, source: 'app', needs_check: true, merged_into_id: null }, 'LOC').id;
        }
        if (c.kind === 'move_task') {
          const t = S().getById('jobTasks', c.task_id);
          S().update('jobTasks', t.id, { location_id: locId, moved_from_location_id: t.location_id, gps_arrived_at: null, reached_at: null, description: c.what_to_do || t.description });
          tripLog(job.id, at, `Change approved by ${actor.name} (${as}): ${ACTIVITIES[t.activity] || 'Stop'} moved from ${locName(t.location_id)} to ${locName(locId)}`);
        } else {
          const tasks = tasksOfTrip(job.id);
          const after = c.task_id ? tasks.find(t => t.id === c.task_id) : tasks.filter(t => t.outcome).pop();
          const pos = after ? after.sequence : 0;
          tasks.filter(t => (t.sequence || 0) > pos).forEach(t => S().update('jobTasks', t.id, { sequence: t.sequence + 1 }));
          newTaskId = createTask({ job_id: job.id, request_id: req ? req.id : null, sequence: pos + 1, request_sequence: req ? tasksOfRequest(req.id).length + 1 : null, location_id: locId, activity: c.activity || 'collect', description: c.what_to_do }).id;
          const extra = travelMin(insertionCost(job, [], [{ location_id: locId }]).km) + STOP_MINUTES;
          S().update('jobs', job.id, { expected_end: stamp16(fromAbs(absMin(job.revised_end || job.expected_end) + extra)) });
          tripLog(job.id, at, `Change approved by ${actor.name} (${as}): new stop at ${locName(locId)} after ${after ? locName(after.location_id) : 'the start'}`);
        }
        S().update('tripChangeRequests', c.id, { status: 'Approved', decided_by: actor.name, decided_by_user_id: actor.kind === 'user' ? actor.id : null, decided_as: as, decided_at: at.stamp, created_location_id: c.location_id ? null : locId, new_task_id: newTaskId });
        notifyDriver('driver_change_decided', job.driver_id, `Change approved: ${tripNo(job)}`, `Approved: ${what}.`, { type: 'job', id: job.id });
      } else {
        S().update('tripChangeRequests', c.id, { status: 'Rejected', decided_by: actor.name, decided_by_user_id: actor.kind === 'user' ? actor.id : null, decided_as: as, decided_at: at.stamp, reject_reason: why });
        tripLog(job.id, at, `Change rejected by ${actor.name} (${as}): ${why}`);
        notifyDriver('driver_change_decided', job.driver_id, `Change rejected: ${tripNo(job)}`, `Rejected: ${what}. ${why}`, { type: 'job', id: job.id });
      }
      if (req) {
        requestEvent(req.id, at, req.status, `${approve ? 'Approved' : 'Rejected'} by ${actor.name}: ${what}${approve ? '' : ` (${why})`}`, actor.name);
        if (as !== 'requester') notifyUser('driver_change_decided', req.requester_id, `${tripNo(job)}: change ${approve ? 'approved' : 'rejected'}`, `${actor.name} ${approve ? 'approved' : 'rejected'}: ${what}${approve ? '' : ` (${why})`}.`, { type: 'tripChangeRequest', id: c.id });
        else adminNoteOnce('Driver change decided', `${actor.name} ${approve ? 'approved' : 'rejected'} the change on ${tripNo(job)}: ${what}.`, 'tripChangeRequest', c.id);
      }
      LOG('Trip Sheet', approve ? 'Approve' : 'Reject', `${actor.name} ${approve ? 'approved' : 'rejected'} the driver's change on ${tripNo(job)}: ${what}`, 'job', job.id, []);
    });
    return { ok: true, change: S().getById('tripChangeRequests', c.id), location_id: approve ? locId : null, new_task_id: newTaskId };
  }

  // ---------------------------------------------------------------- breaks, custody, bring back (spec 10)
  function breakTypes() { return (setting('break_types', ['Lunch', 'Tea', 'Prayer', 'Rest', 'Other']) || []).slice(); }
  function currentBreak(driverId) {
    return S().peek('driverBreaks').filter(b => b.driver_id === driverId && b.status === 'On break' && !b.ended_at).map(b => ({ ...b })).pop() || null;
  }
  function breaksOn(driverId, date) { return S().peek('driverBreaks').filter(b => b.driver_id === driverId && dateOf(b.started_at) === date).map(b => ({ ...b })).sort((a, b) => a.started_at.localeCompare(b.started_at)); }
  // Break minutes in [fromMin, toMin) of a date (minutes of that day), capped at the demo clock for an open break.
  function breakMinutes(driverId, date, fromMin = 0, toMin = 1440) {
    const ref = S().getRefDate();
    const nowCap = date === ref ? S().getNowMinutes() : 1440;
    return breaksOn(driverId, date).reduce((sum, b) => {
      const s = tm(timeOf(b.started_at));
      const e = b.ended_at ? (dateOf(b.ended_at) === date ? tm(timeOf(b.ended_at)) : 1440) : nowCap;
      return sum + Math.max(0, Math.min(e, toMin) - Math.max(s, fromMin));
    }, 0);
  }
  function openCustody(vehicleId) { return S().peek('vehicleCustodyLogs').filter(c => c.vehicle_id === vehicleId && !c.to).map(c => ({ ...c })).pop() || null; }
  function closeCustody(vehicleId, at, note) {
    const c = openCustody(vehicleId);
    if (c) S().update('vehicleCustodyLogs', c.id, { to: at.stamp || at, note: c.note ? `${c.note} ${note || ''}`.trim() : (note || '') });
    return c;
  }
  function openCustodyLog(vehicleId, driverId, locationId, kind, at, breakId, note) {
    closeCustody(vehicleId, at, '');
    return S().create('vehicleCustodyLogs', { vehicle_id: vehicleId, driver_id: driverId || null, location_id: locationId, kind, from: at.stamp, to: null, note: note || '', break_id: breakId || null }, 'CUS');
  }
  // Who holds a vehicle and where, when it is not on a trip. null = at its base, nobody holds it.
  function custodyOf(vehicleId) {
    const c = openCustody(vehicleId);
    if (!c) return null;
    const v = S().getById('vehicles', vehicleId);
    const brk = c.break_id ? S().getById('driverBreaks', c.break_id) : null;
    return { ...c, driver: S().getDriverName(c.driver_id), place: locName(c.location_id), vehicle: v ? `${v.registration_number} ${v.model.replace(/\s*\(.*\)$/, '')}` : '',
      text: `${v ? `${v.registration_number} ${v.model.replace(/\s*\(.*\)$/, '')}` : ''}${c.driver_id ? ` with ${S().getDriverName(c.driver_id)}` : ''} at ${locName(c.location_id)}${brk && brk.status === 'On break' ? ' (break)' : (c.kind === 'overnight' ? ' (overnight)' : '')}` };
  }
  // What a fleet board says about a vehicle somebody holds, on the web and in the app: who, where and why, and the last
  // "bring it back" of this custody. The ask stays on show until it is done.
  function holdOf(vehicleId) {
    const c = custodyOf(vehicleId);
    if (!c) return null;
    const v = S().getById('vehicles', vehicleId) || {};
    const kind = c.kind === 'overnight' ? 'overnight' : ((c.kind === 'break' || c.break_id) ? 'break' : (c.kind || 'held'));
    const away = !!c.driver_id && !(v.base_site_id && c.location_id === v.base_site_id);
    const last = S().peek('bringBackRequests').filter(b => b.vehicle_id === vehicleId).sort((a, b) => String(b.asked_at).localeCompare(String(a.asked_at)) || (b._created_seq || 0) - (a._created_seq || 0))[0] || null;
    const ask = last && last.status !== 'Done' && !(c.from && last.asked_at && String(last.asked_at) < String(c.from)) ? { ...last } : null;
    const askText = !ask ? '' : ask.status === 'Asked' ? `Asked at ${timeOf(ask.asked_at)}, waiting for an answer`
      : ask.answer === 'On my way' ? `On my way (${timeOf(ask.answered_at)})` : ask.answer === "Can't now" ? `Can't now: ${ask.reason || '—'}` : ask.status || '';
    return { ...c, phrase: `With ${c.driver || '—'} at ${c.place || '—'} (${kind}) since ${timeOf(c.from)}`, away, ask, ask_text: askText, can_ask: away && !['Asked', 'On my way'].includes((ask || {}).status) };
  }
  function lastVehicleOf(driverId, date) {
    const duties = O().getDriverDuties(driverId, date).filter(x => x.vehicle_id && ['Completed', 'On Trip'].includes(x.status));
    return duties.length ? duties[duties.length - 1].vehicle_id : null;
  }
  // input: { break_type, vehicle_id (or null), location_id (default: the driver's accommodation) }
  function startBreak(driverId, input, actor, opts = {}) {
    const d = S().getDriverWithUser(driverId);
    if (!d) return fail('Driver not found.');
    if (actor && actor.kind === 'user' && actorDriverId(actor) !== driverId) return fail('You can start only your own break.');
    const at = nowAt(opts);
    const f = input || {};
    if (!breakTypes().includes(f.break_type)) return fail('Choose the type of break.', 'break_type');
    if (currentBreak(driverId)) return fail('You are already on a break.');
    const driving = O().getDriverDuties(driverId, at.date).find(x => x.status === 'On Trip');
    if (driving) return fail(`Finish ${driving.ref} first.`);
    const locId = f.location_id || (d.user && d.user.accommodation_id) || d.base_site_id;
    if (!S().getById('locations', locId)) return fail('Choose where you take the break.', 'location_id');
    if (f.vehicle_id) {
      const v = S().getById('vehicles', f.vehicle_id);
      if (!v) return fail('Choose the vehicle.', 'vehicle_id');
      const onTrip = O().getVehicleDuties(f.vehicle_id, at.date).find(x => x.status === 'On Trip');
      if (onTrip) return fail(`${v.registration_number} is on ${onTrip.ref}.`, 'vehicle_id');
      const held = openCustody(f.vehicle_id);
      if (held && held.driver_id && held.driver_id !== driverId) return fail(`${v.registration_number} is with ${S().getDriverName(held.driver_id)}.`, 'vehicle_id');
    }
    let rec = null;
    S().batch(() => {
      rec = S().create('driverBreaks', { driver_id: driverId, date: at.date, break_type: f.break_type, started_at: at.stamp, ended_at: null, vehicle_id: f.vehicle_id || null, location_id: locId, end_vehicle_place: null, end_location_id: null, status: 'On break' }, 'BRK');
      if (f.vehicle_id) openCustodyLog(f.vehicle_id, driverId, locId, 'break', at, rec.id, `${f.break_type} break.`);
      LOG('Drivers', 'Break', `${d.full_name} started a ${f.break_type.toLowerCase()} break at ${at.time} at ${locName(locId)}${f.vehicle_id ? ` with ${S().getVehicleFullLabel(f.vehicle_id)}` : ''}`, 'driver', driverId, []);
    });
    return { ok: true, break: S().getById('driverBreaks', rec.id), suggestedVehicle: lastVehicleOf(driverId, at.date) };
  }
  // The vehicle this break still holds: none when it went back during the break ("It's back at base").
  function breakVehicle(b) {
    const c = b && b.vehicle_id ? openCustody(b.vehicle_id) : null;
    return c && c.driver_id === b.driver_id ? S().getById('vehicles', b.vehicle_id) : null;
  }
  // Closes an open "bring it back" when the vehicle is at base or on the road again.
  function settleBringBack(vehicleId, at) {
    S().peek('bringBackRequests').filter(b => b.vehicle_id === vehicleId && BRING_BACK_OPEN.includes(b.status)).map(b => b.id).forEach(id => {
      const b = S().update('bringBackRequests', id, { status: 'Done', done_at: at.stamp });
      adminNoteOnce('Bring back done', `${S().getDriverName(b.driver_id)}: ${(S().getById('vehicles', vehicleId) || {}).registration_number} is back.`, 'bringBackRequest', id);
    });
  }
  // input: { vehicle_place: 'base' | 'here' | 'other', location_id (for other) }
  function endBreak(driverId, input, actor, opts = {}) {
    const b = currentBreak(driverId);
    if (!b) return fail('You are not on a break.');
    if (actor && actor.kind === 'user' && actorDriverId(actor) !== driverId) return fail('You can end only your own break.');
    const at = nowAt(opts);
    const f = input || {};
    const v = breakVehicle(b);
    if (v && !['base', 'here', 'other'].includes(f.vehicle_place)) return fail(`Where is ${v.registration_number} now?`, 'vehicle_place');
    if (v && f.vehicle_place === 'other' && !S().getById('locations', f.location_id)) return fail('Choose the place.', 'location_id');
    S().batch(() => {
      let endLoc = null;
      if (v) {
        closeCustody(v.id, at, 'Break ended.');
        if (f.vehicle_place === 'here') { endLoc = b.location_id; openCustodyLog(v.id, driverId, endLoc, 'after_break', at, null, 'Left at the break place.'); }
        if (f.vehicle_place === 'other') { endLoc = f.location_id; openCustodyLog(v.id, driverId, endLoc, 'after_break', at, null, ''); }
        if (f.vehicle_place === 'base') { endLoc = v.base_site_id || null; settleBringBack(v.id, at); }
      }
      S().update('driverBreaks', b.id, { ended_at: at.stamp, status: 'Ended', end_vehicle_place: v ? f.vehicle_place : (b.vehicle_id ? 'base' : null), end_location_id: endLoc });
      LOG('Drivers', 'Break', `${S().getDriverName(driverId)} ended the break at ${at.time}${v ? `; ${v.registration_number} ${f.vehicle_place === 'base' ? 'back at base' : `at ${locName(endLoc)}`}` : ''}`, 'driver', driverId, []);
    });
    return { ok: true, break: S().getById('driverBreaks', b.id) };
  }
  // End of day: "Where is the vehicle tonight?" place: 'base' | 'accommodation' | 'other' (+ location_id).
  function setOvernightCustody(vehicleId, driverId, input, actor, opts = {}) {
    const v = S().getById('vehicles', vehicleId);
    if (!v) return fail('Vehicle not found.');
    const f = input || {};
    if (!['base', 'accommodation', 'other'].includes(f.place)) return fail('Where is the vehicle tonight?', 'place');
    const d = S().getDriverWithUser(driverId);
    const locId = f.place === 'accommodation' ? (d && d.user && d.user.accommodation_id) : f.location_id;
    if (f.place !== 'base' && !S().getById('locations', locId)) return fail('Choose the place.', 'location_id');
    const at = nowAt(opts);
    S().batch(() => {
      if (f.place === 'base') { closeCustody(vehicleId, at, 'At base overnight.'); settleBringBack(vehicleId, at); }
      else openCustodyLog(vehicleId, driverId, locId, 'overnight', at, null, 'Overnight.');
      LOG('Vehicles', 'Custody', `${S().getDriverName(driverId)}: ${v.registration_number} tonight ${f.place === 'base' ? 'at base' : `at ${locName(locId)}`}`, 'vehicle', vehicleId, []);
    });
    return { ok: true, custody: custodyOf(vehicleId) };
  }
  function nextBringBackId() {
    let max = 0;
    S().peek('bringBackRequests').forEach(b => { const m = String(b.id || '').match(/^BBR-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
    return `BBR-${String(max + 1).padStart(3, '0')}`;
  }
  // "Ask to bring it back": production managers and the admin.
  function askBringBack(vehicleId, actor, opts = {}) {
    if (!actor || !(actor.kind === 'admin' || (actor.kind === 'user' && actor.role === 'Production Manager' && can(actor, 'create_trips')))) return fail('Only a production manager or an administrator asks for a vehicle back.');
    const c = openCustody(vehicleId);
    if (!c || !c.driver_id) return fail('Nobody holds this vehicle away from base.');
    const open = S().peek('bringBackRequests').find(b => b.vehicle_id === vehicleId && BRING_BACK_OPEN.includes(b.status));
    if (open) return fail(open.status === 'Asked' ? 'Already asked. Waiting for the driver.' : `${S().getDriverName(open.driver_id)} is already on the way with it.`);
    const v = S().getById('vehicles', vehicleId);
    const to = (opts && opts.to_location_id) || v.base_site_id;
    const at = nowAt(opts);
    const id = nextBringBackId();
    S().batch(() => {
      S().create('bringBackRequests', { id, vehicle_id: vehicleId, driver_id: c.driver_id, from_location_id: c.location_id, to_location_id: to, asked_by: actor.name, asked_by_user_id: actor.kind === 'user' ? actor.id : null, asked_at: at.stamp, status: 'Asked', answer: null, answered_at: null, reason: '', done_at: null }, 'BBR');
      notifyDriver('bring_back', c.driver_id, `Bring ${v.registration_number} back`, `Please bring ${v.registration_number} to ${locName(to)} now.`, { type: 'bringBackRequest', id });
      LOG('Vehicles', 'Bring back', `${actor.name} asked ${S().getDriverName(c.driver_id)} to bring ${v.registration_number} to ${locName(to)}`, 'vehicle', vehicleId, []);
    });
    return { ok: true, request: S().getById('bringBackRequests', id) };
  }
  function answerBringBack(id, answer, reason, actor, opts = {}) {
    const b = S().getById('bringBackRequests', id);
    if (!b || b.status !== 'Asked') return fail('There is nothing to answer.');
    if (actor && actor.kind === 'user' && actorDriverId(actor) !== b.driver_id) return fail('This is for another driver.');
    if (!BRING_BACK_ANSWERS.includes(answer)) return fail('Answer On my way or Can\'t now.', 'answer');
    if (answer === "Can't now" && norm(reason).length < 3) return fail('Say why, so the office can plan.', 'reason');
    const at = nowAt(opts);
    const v = S().getById('vehicles', b.vehicle_id);
    S().batch(() => {
      S().update('bringBackRequests', id, { status: answer === 'On my way' ? 'On my way' : "Can't now", answer, answered_at: at.stamp, reason: norm(reason) });
      const txt = answer === 'On my way' ? `On my way with ${v.registration_number}` : `Can't bring ${v.registration_number} now: ${norm(reason)}`;
      if (b.asked_by_user_id) notifyUser('bring_back_answer', b.asked_by_user_id, `${S().getDriverName(b.driver_id)}: ${answer}`, endSentence(`${S().getDriverName(b.driver_id)}: ${txt}`), { type: 'bringBackRequest', id });
      ADMIN_NOTE('Bring back: driver answered', endSentence(`${S().getDriverName(b.driver_id)}: ${txt}`), 'bringBackRequest', id);
    });
    return { ok: true, request: S().getById('bringBackRequests', id) };
  }
  // The vehicle is back: custody ends (the driver's End break with "Back at base" also does this).
  function bringBackDone(id, actor, opts = {}) {
    const b = S().getById('bringBackRequests', id);
    // Also after "Can't now", as long as the driver still has the vehicle: they brought it back later.
    const still = b && b.status === "Can't now" && (custodyOf(b.vehicle_id) || {}).driver_id === b.driver_id;
    if (!b || !(still || BRING_BACK_OPEN.includes(b.status))) return fail('Nothing to close.');
    if (actor && actor.kind === 'user' && actorDriverId(actor) !== b.driver_id) return fail('This is for another driver.');
    const at = nowAt(opts);
    S().batch(() => {
      closeCustody(b.vehicle_id, at, 'Brought back.');
      S().update('bringBackRequests', id, { status: 'Done', done_at: at.stamp });
      const plate = (S().getById('vehicles', b.vehicle_id) || {}).registration_number || 'the vehicle';
      adminNoteOnce('Bring back done', `${S().getDriverName(b.driver_id)} brought ${plate} back.`, 'bringBackRequest', id);
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- outside bookings (spec 8)
  function outsideBookingForJob(jobId) { return S().peek('outsideBookings').filter(b => b.job_id === jobId).map(b => ({ ...b })).pop() || null; }
  function canArrange(booking, actor) {
    if (!booking || !actor) return false;
    if (isPlanner(actor)) return true;
    return actor.kind === 'user' && booking.arranger_user_id === actor.id && can(actor, 'arrange_outside');
  }
  // Way B before approval: the head sees "Waiting for the production manager" and cannot record a booking.
  function outsideStateForRequest(requestId) {
    const r = S().getById('vehicleRequests', requestId);
    if (!r) return null;
    const b = S().peek('outsideBookings').find(x => x.request_id === r.id || (r.linked_job_id && x.job_id === r.linked_job_id));
    if (b) return { state: b.status, booking: { ...b } };
    if (r.outside_self_arrange && r.status === 'Pending') return { state: 'Waiting for the production manager', booking: null };
    return null;
  }
  // details: { supplier, vehicle_number, driver_name, driver_phone, cost }
  function recordBooking(bookingId, details, actor, opts = {}) {
    const b = S().getById('outsideBookings', bookingId);
    if (!b) return fail('This outside vehicle was not found.');
    if (!canArrange(b, actor)) return fail('Only the arranger or a planner records the booking.');
    if (!['To arrange', 'Booked'].includes(b.status)) return fail(`This outside vehicle is ${b.status.toLowerCase()}.`);
    const f = details || {};
    if (norm(f.supplier).length < 2) return fail('Enter the supplier.', 'supplier');
    if (norm(f.vehicle_number).length < 2) return fail('Enter the vehicle number.', 'vehicle_number');
    if (norm(f.driver_name).length < 2) return fail('Enter the driver\'s name.', 'driver_name');
    if (!/^[+0-9 ()-]{7,20}$/.test(norm(f.driver_phone))) return fail('Enter the driver\'s phone.', 'driver_phone');
    const cost = f.cost === '' || f.cost === null || f.cost === undefined ? null : Number(f.cost);
    if (cost !== null && (!Number.isFinite(cost) || cost < 0)) return fail('The cost is a number, or leave it empty.', 'cost');
    const at = nowAt(opts);
    const job = S().getById('jobs', b.job_id);
    S().batch(() => {
      S().update('outsideBookings', b.id, { status: 'Booked', supplier: norm(f.supplier), vehicle_number: norm(f.vehicle_number), driver_name: norm(f.driver_name), driver_phone: norm(f.driver_phone), cost, booked_at: at.stamp, booked_by: actor.name });
      S().update('jobs', job.id, { status: 'Booked' });
      tripLog(job.id, at, `Outside vehicle booked by ${actor.name}: ${norm(f.supplier)}, ${norm(f.vehicle_number)}, driver ${norm(f.driver_name)}`);
      const msg = `${tripNo(job)}: ${norm(f.supplier)} ${norm(f.vehicle_number)}, driver ${norm(f.driver_name)} (${norm(f.driver_phone)}), ${when(job.planned_start)}.`;
      const seen = new Set([actor.id]);
      requestIdsOfTrip(job).forEach(id => { const r = S().getById('vehicleRequests', id); if (r && !seen.has(r.requester_id)) { seen.add(r.requester_id); notifyUser('outside_booked', r.requester_id, `${tripNo(job)}: outside vehicle booked`, msg, { type: 'job', id: job.id }); } requestEvent(id, at, r ? r.status : '', `Outside vehicle booked: ${norm(f.supplier)}, ${norm(f.vehicle_number)}`, actor.name); });
      plannerUsers().filter(u => !seen.has(u.id)).forEach(u => notifyUser('outside_booked', u.id, `${tripNo(job)}: outside vehicle booked`, msg, { type: 'job', id: job.id }));
      adminNoteOnce('Outside vehicle booked', msg, 'outsideBooking', b.id);
      LOG('Outside Vehicles', 'Update', `${actor.name} booked ${b.id} for ${tripNo(job)}: ${norm(f.supplier)}, ${norm(f.vehicle_number)}`, 'outsideBooking', b.id, []);
    });
    return { ok: true, booking: S().getById('outsideBookings', b.id) };
  }
  // After the job: Mark done with the outcome and remark, as at Job Done.
  function markOutsideDone(bookingId, input, actor, opts = {}) {
    const b = S().getById('outsideBookings', bookingId);
    if (!b) return fail('This outside vehicle was not found.');
    if (!canArrange(b, actor)) return fail('Only the arranger or a planner marks it done.');
    if (b.status !== 'Booked') return fail(b.status === 'To arrange' ? 'Record the booking first.' : `This outside vehicle is ${b.status.toLowerCase()}.`);
    const outcome = (input && input.outcome) || 'done';
    const p = outcomeProblem(outcome, input && input.remark); if (p) return p;
    const at = nowAt(opts);
    const job = S().getById('jobs', b.job_id);
    S().batch(() => {
      S().update('outsideBookings', b.id, { status: 'Completed', done_at: at.stamp, outcome, outcome_remark: norm(input && input.remark) });
      S().update('jobs', job.id, { status: 'Completed', actual_end: stamp16(at.stamp) });
      tripLog(job.id, at, `Marked done by ${actor.name} (${OUTCOMES[outcome].toLowerCase()})${input && input.remark ? `: ${norm(input.remark)}` : ''}`);
      tasksOfTrip(job.id).filter(t => !t.outcome && t.status !== 'Cancelled').forEach(t => applyTaskOutcome(t.id, { outcome, remark: input && input.remark }, at, actor.name));
      // No driver taps Finish on an outside trip, so the requesters hear it here (as trip_completed does for company trips).
      notifyTripRequesters(job, 'trip_completed', `${tripNo(job)} completed`, endSentence(`${tripNo(job)} is completed at ${at.time} (${b.supplier || 'outside vehicle'} ${b.vehicle_number || ''}`.trim() + ')'));
      LOG('Outside Vehicles', 'Complete', `${actor.name} marked ${b.id} (${tripNo(job)}) done: ${OUTCOMES[outcome]}`, 'outsideBooking', b.id, []);
    });
    return { ok: true, booking: S().getById('outsideBookings', b.id), job: S().getById('jobs', job.id) };
  }
  function cancelBookingRecord(jobId, why, at) {
    const b = outsideBookingForJob(jobId);
    if (b && !['Completed', 'Cancelled'].includes(b.status)) {
      S().update('outsideBookings', b.id, { status: 'Cancelled', cancelled_at: at.stamp, cancel_reason: why });
      const job = S().getById('jobs', jobId);
      adminNoteOnce('Outside vehicle cancelled', `${job ? tripNo(job) : b.id}: ${why}`, 'outsideBooking', b.id);
    }
  }
  // The arranger or a planner cancels with a reason; the requests go back to planning.
  function cancelOutside(bookingId, reason, actor, opts = {}) {
    const b = S().getById('outsideBookings', bookingId);
    if (!b) return fail('This outside vehicle was not found.');
    if (!canArrange(b, actor)) return fail('Only the arranger or a planner cancels it.');
    if (['Completed', 'Cancelled'].includes(b.status)) return fail(`This outside vehicle is ${b.status.toLowerCase()}.`);
    const why = norm(reason);
    if (why.length < 3) return fail('Give the reason.', 'reason');
    const at = nowAt(opts);
    const job = S().getById('jobs', b.job_id);
    S().batch(() => {
      S().update('outsideBookings', b.id, { status: 'Cancelled', cancelled_at: at.stamp, cancel_reason: why });
      S().update('jobs', job.id, { status: 'Cancelled', cancel_reason: why });
      tripLog(job.id, at, `Outside vehicle cancelled by ${actor.name}: ${why}`);
      requestIdsOfTrip(job).forEach(id => {
        const r = S().getById('vehicleRequests', id);
        if (!r || CLOSED_REQUEST.includes(r.status)) return;
        tasksOfRequest(id).forEach(t => S().update('jobTasks', t.id, { job_id: null, removed_from_job_id: job.id }));
        S().update('vehicleRequests', id, { status: 'Pending', linked_job_id: null, planned_at: null });
        requestEvent(id, at, 'Pending', `Outside vehicle cancelled by ${actor.name} (${why}); back to planning`, actor.name);
        notifyUser('request_changed', r.requester_id, `${r.id}: outside vehicle cancelled`, `${endSentence(`${actor.name} cancelled the outside vehicle: ${why}`)} The request is back with the planners.`, { type: 'vehicleRequest', id: r.id });
      });
      notifyPlanners('request_changed', `${tripNo(job)}: outside vehicle cancelled`, `${endSentence(`${actor.name} cancelled ${b.id}: ${why}`)} Plan the request again.`, { type: 'job', id: job.id }, actor.id);
      adminNoteOnce('Outside vehicle cancelled', `${tripNo(job)}: ${why}`, 'outsideBooking', b.id);
      LOG('Outside Vehicles', 'Cancel', `${actor.name} cancelled ${b.id} (${tripNo(job)}): ${why}`, 'outsideBooking', b.id, []);
    });
    return { ok: true, booking: S().getById('outsideBookings', b.id) };
  }
  // H8: cancel a trip that is not on the road. Requests on it go back to Pending; the trip's own tasks stay.
  // An outside booking is marked cancelled here. Do not call cancelOutside (that path already returns the requests).
  function cancelTrip(jobId, reason, actor, opts = {}) {
    if (!can(actor, 'create_trips')) return fail('You do not have permission to cancel trips.');
    const job = S().getById('jobs', jobId);
    if (!job) return fail('Trip not found.');
    if (['On Trip', 'Completed', 'Cancelled'].includes(job.status)) return fail('This trip can no longer be cancelled.');
    const why = norm(reason);
    if (!why) return fail('Enter a cancellation reason.', 'reason');
    if (why.length > 200) return fail('Keep the reason under 200 characters.', 'reason');
    const at = nowAt(opts);
    const ids = requestIdsOfTrip(job);
    const back = [];
    S().batch(() => {
      S().update('jobs', job.id, { status: 'Cancelled', cancel_reason: why });
      tripLog(job.id, at, `Cancelled by ${actor.name}: ${why}`);
      ids.forEach(id => {
        const r = S().getById('vehicleRequests', id);
        if (!r || CLOSED_REQUEST.includes(r.status)) return;
        tasksOfRequest(id).forEach(t => {
          if (t.job_id !== job.id) return;
          S().update('jobTasks', t.id, { job_id: null, removed_from_job_id: job.id, status: 'Pending', outcome: null, outcome_remark: '', outcome_at: null, on_hold: false });
        });
        S().update('vehicleRequests', id, { status: 'Pending', linked_job_id: null, planned_at: null });
        requestEvent(id, at, 'Pending', `${tripNo(job)} was cancelled: ${why}. Back with the production manager to plan again.`, actor.name);
        notifyUser('request_changed', r.requester_id, `${r.id}: ${tripNo(job)} cancelled`, `${tripNo(job)} was cancelled: ${why}. Your request is back with the production manager to plan again.`, { type: 'vehicleRequest', id: r.id });
        back.push({ id: r.id, request_number: r.request_number || r.id, status: 'Pending' });
      });
      if (job.vehicle_mode === 'outside') cancelBookingRecord(job.id, why, at);
      const title = `${tripNo(job)} cancelled`;
      const msg = `${tripNo(job)} on ${dayLabel(job.date)} is cancelled: ${why}`;
      if (job.driver_id) notifyDriver('trip_cancelled', job.driver_id, title, msg, { type: 'job', id: job.id });
      else if (job.vehicle_mode === 'outside') {
        const b = outsideBookingForJob(job.id);
        if (b && b.arranger_user_id) notifyUser('trip_cancelled', b.arranger_user_id, title, msg, { type: 'job', id: job.id });
      }
      S().peek('driverReleases').filter(r => r.job_id === job.id && r.status !== 'Cancelled').forEach(r => S().update('driverReleases', r.id, { status: 'Cancelled' }));
      LOG('Trip Sheet', 'Cancel', `Cancelled ${tripNo(job)}: ${why}`, 'job', job.id, []);
    });
    return { ok: true, job: S().getById('jobs', job.id), requests_back_to_pending: back };
  }
  // A trip the planner creates with no request, on an outside vehicle. Company trips stay on the trip form's own save.
  function createDirectOutsideTrip(form, actor, opts = {}) {
    if (!isPlanner(actor)) return fail('Only a production manager or an administrator plans trips.');
    const f = form || {};
    const vt = f.vehicle_type_id ? S().getById('vehicleTypes', f.vehicle_type_id) : null;
    if (!vt) return fail('Choose the vehicle type.', 'vehicle_type_id');
    const arranger = f.arranger_user_id ? S().getById('users', f.arranger_user_id) : null;
    if (!arranger || arranger.status !== 'Active' || !['Production Manager', 'Department Head'].includes(arranger.role) || !S().roleCan(arranger.role, 'arrange_outside')) return fail('Choose who arranges the vehicle.', 'arranger_user_id');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(norm(f.date))) return fail('Choose the date.', 'date');
    if (!/^\d{2}:\d{2}$/.test(norm(f.start_time))) return fail('Choose the start time.', 'start_time');
    if (!f.start_location_id || !S().getById('locations', f.start_location_id)) return fail('Choose where to start.', 'start_location_id');
    const cat = f.trip_type_id ? S().getById('tripTypes', f.trip_type_id) : null;
    if (!cat) return fail('Choose what the trip is for.', 'trip_type_id');
    const at = nowAt(opts);
    const tasks = Array.isArray(f.tasks) ? f.tasks.filter(t => t.location_id) : [];
    const endLoc = f.end_location_id || (tasks.length ? tasks[tasks.length - 1].location_id : f.start_location_id);
    const endStamp = f.end_time ? `${f.date}T${f.end_time}` : fromAbs(absMin(`${f.date}T${f.start_time}`) + 120);
    const id = nextJobId();
    const no = nextTripNumber();
    const dep = f.department_id || (generalDepartment() || {}).id || null;
    const job = {
      id, job_number: no, trip_number: no, trip_type_id: cat.id, priority: PRIORITIES.includes(f.priority) ? f.priority : 'Fixed', department_id: dep, vehicle_mode: 'outside', vehicle_type_id: vt.id,
      source_type: 'Direct Job', vehicle_request_id: null, date: f.date, planned_start: `${f.date}T${f.start_time}`, expected_end: stamp16(endStamp), revised_end: null, actual_start: null, actual_end: null,
      vehicle_id: null, driver_id: null, start_location_id: f.start_location_id, end_location_id: endLoc, destination_action: f.destination_action || 'Complete at Destination', return_location_id: f.return_location_id || null,
      status: 'To arrange', passenger_count: Number(f.passenger_count) || 0, passenger_name: norm(f.passenger_name), contact_number: norm(f.contact_number), instructions: norm(f.note || f.instructions),
      attachment: f.attachment || null, created_by: actor.name, cancel_reason: '', vehicle_class: vt.vehicle_class || cat.classification || 'Goods', flight_number: norm(f.flight_number), flight_datetime: f.flight_datetime || '',
      goods_items: f.goods_items || [], total_weight_kg: (f.goods_items || []).reduce((a, g) => a + (Number(g.weight_kg) || 0), 0), repeat_series_id: null, pod: null
    };
    S().batch(() => {
      S().create('jobs', job, 'JOB');
      tasks.forEach((t, i) => createTask({ job_id: id, sequence: i + 1, location_id: t.location_id, activity: ACTIVITIES[t.activity] ? t.activity : 'other', description: norm(t.description), instructions: norm(t.description) || 'Other', planned_time: t.planned_time || null }));
      S().create('outsideBookings', { id: nextOutsideId(), job_id: id, request_id: null, vehicle_type_id: vt.id, arranger_user_id: arranger.id, arranger_is_requester: false, approved_by: actor.name, approved_at: at.stamp, status: 'To arrange', supplier: '', vehicle_number: '', driver_name: '', driver_phone: '', cost: null, booked_at: null, booked_by: '', done_at: null, outcome: null, outcome_remark: '', cancelled_at: null, cancel_reason: '', note: norm(f.note) }, 'OUT');
      tripLog(id, at, `Outside trip created by ${actor.name}: ${vt.name}, arranged by ${fullName(arranger)}`);
      const arrangeMsg = `Please arrange 1 ${vt.name.toLowerCase()}: ${locName(job.start_location_id)} → ${locName(endLoc)}, ${when(job.planned_start)}. ${no}.`;
      notifyUser('outside_to_arrange', arranger.id, `Please arrange 1 ${vt.name.toLowerCase()}`, arrangeMsg, { type: 'job', id });
      adminNoteOnce('Outside vehicle to arrange', arrangeMsg, 'job', id);
      LOG('Trip Sheet', 'Create', `${actor.name} created outside trip ${no} (${vt.name}), arranger ${fullName(arranger)}`, 'job', id, []);
    });
    return { ok: true, job: S().getById('jobs', id), booking: outsideBookingForJob(id) };
  }
  function outsideToday(date) {
    const d = date || S().getRefDate();
    return S().peek('jobs').filter(j => j.vehicle_mode === 'outside' && j.date === d && j.status !== 'Cancelled').map(j => ({ job: { ...j }, booking: outsideBookingForJob(j.id) }));
  }

  // ---------------------------------------------------------------- live location (spec 9)
  function pingsFor(jobId) { return S().peek('locationPings').filter(p => p.job_id === jobId).map(p => ({ ...p })).sort((a, b) => a.at.localeCompare(b.at)); }
  // "10:23, last known" when the last position is older than five minutes or from another day.
  function seenText(at) {
    const time = String(at || '').slice(11, 16);
    if (!time) return '—';
    const age = S().getNowMinutes() - tm(time);
    if (dateOf(at) !== S().getRefDate() || age > 5) return `${time}, last known`;
    return age <= 0 ? `${time}, just now` : `${time}, ${age} min ago`;
  }
  function nextStopName(jobId) {
    const t = tasksOfTrip(jobId).find(x => !x.outcome && x.status !== 'Cancelled' && !x.trip_point);
    return t ? locName(t.location_id) : '—';
  }
  // The last known point of every trip or run in progress (driver, vehicle, time). Shared during trips only.
  function livePositions() {
    const live = S().peek('jobs').filter(j => j.status === 'On Trip');
    return live.map(j => { const p = pingsFor(j.id).pop(); return p ? { job_id: j.id, trip_number: tripNo(j), driver_id: j.driver_id, driver: S().getDriverName(j.driver_id), vehicle_id: j.vehicle_id, at: p.at, latitude: p.latitude, longitude: p.longitude } : null; }).filter(Boolean);
  }
  function sharingFor(driverId) {
    if (currentBreak(driverId)) return { sharing: false, text: '' };
    const on = S().peek('jobs').find(j => j.driver_id === driverId && j.status === 'On Trip');
    if (on) return { sharing: true, text: `Sharing location for ${tripNo(on)}`, job_id: on.id };
    const run = S().peek('dailyTransportRuns').find(r => r.driver_id === driverId && r.status === 'On Trip');
    if (run) return { sharing: true, text: `Sharing location for ${run.run_number}`, run_id: run.id };
    return { sharing: false, text: '' };
  }
  // Within arrival_radius_m of the next open stop: ask "You are at X. Mark reached?" (never marks it by itself).
  function arrivalPrompt(jobId, lat, lng) {
    const job = S().getById('jobs', jobId);
    if (!job || job.status !== 'On Trip') return null;
    const radius = Number(setting('arrival_radius_m', 150)) / 1000;
    const next = tasksOfTrip(jobId).find(t => !t.outcome && t.status !== 'Cancelled' && !t.trip_point && !t.on_hold);
    if (next && next.reached_at) return null;
    const target = next ? next.location_id : job.end_location_id;
    const c = coord(target);
    if (!c) return null;
    const R = Math.PI / 180;
    const dLat = (c[0] - lat) * R; const dLng = (c[1] - lng) * R;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat * R) * Math.cos(c[0] * R) * Math.sin(dLng / 2) ** 2;
    const km = 6371 * 2 * Math.asin(Math.sqrt(h));
    return km <= radius ? { task_id: next ? next.id : null, location_id: target, text: `You are at ${locName(target)}. Mark reached?`, metres: Math.round(km * 1000) } : null;
  }
  function recordGpsArrival(taskId, opts) {
    const t = S().getById('jobTasks', taskId);
    if (!t || t.gps_arrived_at) return null;
    return S().update('jobTasks', taskId, { gps_arrived_at: nowAt(opts).time });
  }
  // Punctuality uses the GPS arrival when there is one, else the tap.
  const arrivalTimeOf = (p) => p.gps_arrived_at || p.reached_at || null;

  global.RequestService = {
    PRIORITIES, REQUEST_STATUSES, CLOSED_REQUEST, ACTIVITIES, OUTCOMES, OUTSIDE_STATUSES, CHANGE_KINDS, BRING_BACK_ANSWERS, EVENTS, AVG_KMH, STOP_MINUTES,
    // actors and permissions
    actorUser, actorAdmin, currentActor, SYSTEM, can, isPlanner, isHead, plannerUsers, requestDepartments, actsForRequester, requestsFor,
    departments, generalDepartment, departmentName, departmentHeads, departmentInUse, canDeleteDepartment, deactivateDepartment, movePeople, createDepartment, renameDepartment, activateDepartment, deleteDepartment,
    taskView, tripView, tasksOfRequest, tasksOfTrip, requestIdsOfTrip, tripsOfRequest, requestTimeline, notifyTripRequesters, tellReassigned,
    // requests
    nextRequestNumber, nextTripNumber, requestWindow, inbox, priorityOrder, validateRequest, createRequest, adoptLegacyRequest, attachLegacyApproval, addRequestEvent, editRequest, cancelRequest,
    // planning
    planPreview, planNewTrip, addToTrip, planOutside, approveHeadArrangement, rejectRequest, keepPlan, planAgain, cancelTrip, canGoWith, requestsForTrip, suggestOrder, suggestOrderDraft, orderTimes, applyOrder, saveTripStops, driverDay, fieldWord, changeLines,
    kmBetween, isFixedStop,
    // driving and closing
    applyTaskOutcome, closeRequestIfDone, onTripStarted, onTripFinished, requestAgainDraft,
    // driver change
    askChange, escalateDueChanges, changeDeciders, canDecideChange, decideChange,
    // breaks and custody
    breakTypes, currentBreak, breaksOn, breakMinutes, custodyOf, holdOf, breakVehicle, lastVehicleOf, vehicleTakenOut, startBreak, endBreak, setOvernightCustody, closeCustody, askBringBack, answerBringBack, bringBackDone,
    // outside
    outsideBookingForJob, outsideStateForRequest, canArrange, recordBooking, markOutsideDone, cancelOutside, createDirectOutsideTrip, outsideToday,
    // location
    pingsFor, livePositions, seenText, nextStopName, sharingFor, arrivalPrompt, recordGpsArrival, arrivalTimeOf
  };
})(window);
