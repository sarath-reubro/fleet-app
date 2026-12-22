(function (global) {
  'use strict';

  // v1.1 prototype (seed 3.2.2): its own key (fdms11_), so v1.0 and v1.1 can share one origin without touching each other.
  const STORAGE_KEY = 'fdms11_prototype_db';

  const DEFAULT_SETTINGS = {
    company: { name: 'MSPV', tagline: 'Fleet & Driver Management', address: 'P.O. Box 120046, Dubai, United Arab Emirates', phone: '', email: '', logo: null },
    working_window: { start: '05:00', end: '22:00' },
    oncall_shifts: { Day: { start: '06:00', end: '18:00' }, Night: { start: '18:00', end: '06:00' } },
    planning_days: 7,
    late_start_minutes: 15,
    punctuality_tolerance: 5,
    expiry_reminder_days: 30,
    service_due_km: 500,
    service_due_days: 14,
    materials: ['Laser-cut steel', 'Bending steel', 'Scrap', 'Welding machine', 'Hardware / consumables', 'Documents', 'Other'],
    units: ['Pieces', 'Bundles', 'Kilograms', 'Tonnes', 'Boxes', 'Other'],
    vehicle_types: ['Bus', 'Van', 'Car / Sedan', 'Pickup', 'Light truck'],
    vehicle_classes: ['Passenger', 'Goods'],
    location_types: ['Work site', 'Accommodation', 'Airport', 'Hospital', 'Hotel', 'Supplier', 'Office', 'Other'],
    leave_types: ['Annual', 'Sick', 'Emergency', 'Unpaid', 'Other'],
    driver_types: [
      { name: 'Permanent', description: 'Full-time driver. Offered for trips during duty hours.', default_start: '07:00', default_end: '16:00' },
      { name: 'Part-time (production)', description: 'Production employee who drives the staff bus. Works in production between runs; offered for other trips only as a last resort.', default_start: '05:00', default_end: '14:00' }
    ],
    scheduled_reports: [],
    // v1.1 (data model 3.2)
    nearby_km: 3, change_answer_minutes: 10, arrival_radius_m: 150, location_interval_s: 60, location_retention_days: 90,
    employees_on_no_run_check: false, break_types: ['Lunch', 'Tea', 'Prayer', 'Rest', 'Other']
  };

  let cache = null;
  let batchDepth = 0;
  let dirty = false;
  let version = 0;

  function clone(obj) {
    return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
  }

  function ensureArrays(db, keys) {
    keys.forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });
  }

  function migrateDb(db) {
    if (!db) return db;
    ensureArrays(db, ['vehicleIssues', 'vehicleReplacements', 'driverReleases', 'onCallCallouts', 'employeeAbsences',
      'vehicleServices', 'documentTypes', 'notificationTemplates', 'notificationDeliveries', 'rolePermissions', 'driverLeaves',
      'vehicleOdometerLogs', 'driverAvailabilityLogs',
      // v1.1 (data model 3.2)
      'departments', 'vehicleTypes', 'requestEvents', 'outsideBookings', 'tripChangeRequests', 'driverBreaks', 'vehicleCustodyLogs', 'bringBackRequests', 'locationPings']);
    if (!db.settings) db.settings = clone(DEFAULT_SETTINGS);
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (db.settings[k] === undefined) db.settings[k] = clone(DEFAULT_SETTINGS[k]);
    }
    if (!db.meta) db.meta = {};
    if (!db.meta.timezone) db.meta.timezone = 'Asia/Dubai';
    if (!db.meta.planning_days) db.meta.planning_days = db.settings.planning_days || 7;
    if (!db.meta.demo_time) db.meta.demo_time = '10:30';
    if (Array.isArray(db.dailyTransportRuns)) {
      db.dailyTransportRuns.forEach(r => {
        if (!r.overrides) r.overrides = { driver: !!r.manual_override, vehicle: false, times: false, passengers: false };
        if (!Array.isArray(r.assignment_history)) r.assignment_history = [];
        if (r.original_driver_id === undefined) r.original_driver_id = r.driver_id || null;
      });
    }
    if (Array.isArray(db.driverAssignments)) {
      db.driverAssignments.forEach(a => { if (!a.assignment_type) a.assignment_type = 'Regular'; });
    }
    return db;
  }

  function seedIsNewer(stored) {
    const seed = global.FDMS_SEED_DATA || {};
    const sv = seed.meta && seed.meta.prototype_version;
    const cv = stored.meta && stored.meta.prototype_version;
    return sv && cv !== sv;
  }

  // Mobile app offline mode (Mobile app, Dec 2026, S04). While a shadow is set, writes stay in this tab's memory and are never
  // saved to localStorage; every fresh load (after another tab's write) re-applies the phone's queued actions through
  // shadow.replay(). The admin panel never sets a shadow, so it behaves exactly as before.
  let shadow = null;
  function setShadow(opts) {
    shadow = opts && typeof opts.replay === 'function' ? { replay: opts.replay, busy: false } : null;
    cache = null;
    version++;
  }
  function isShadow() { return !!shadow; }

  function loadDb() {
    if (cache) return cache;
    loadDbFromStorage();
    if (shadow && !shadow.busy) {
      shadow.busy = true;
      try { shadow.replay(); } catch (e) { console.error('Offline replay failed', e); } finally { if (shadow) shadow.busy = false; }
    }
    return cache;
  }

  function loadDbFromStorage() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.vehicles) && !seedIsNewer(parsed)) {
          cache = migrateDb(parsed);
          return cache;
        }
      } catch (e) {
        console.warn('Stored demo data could not be read; loading the sample data again.', e);
      }
    }
    cache = migrateDb(clone(global.FDMS_SEED_DATA || {}));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    return cache;
  }

  function flush() {
    if (!cache) return;
    if (shadow) { dirty = false; return; }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    dirty = false;
  }

  function saveDb(db) {
    cache = db;
    version++;
    if (batchDepth > 0) { dirty = true; return; }
    flush();
  }

  // Group many writes into one save.
  function batch(fn) {
    batchDepth++;
    try { return fn(); }
    finally {
      batchDepth--;
      if (batchDepth === 0 && dirty) flush();
    }
  }

  window.addEventListener('storage', e => { if (e.key === STORAGE_KEY) { cache = null; version++; } });
  function getVersion() { return version; }

  function init() { loadDb(); return true; }
  function getDb() { return loadDb(); }

  function getAll(collection) {
    const db = loadDb();
    return clone(db[collection] || []);
  }

  // Read-only live array for hot paths. Never mutate the result.
  function peek(collection) {
    const db = loadDb();
    return db[collection] || [];
  }

  function getById(collection, id) {
    if (!id) return null;
    const item = peek(collection).find(it => it.id === id);
    return item ? clone(item) : null;
  }

  function setCollection(collection, items) {
    const db = loadDb();
    db[collection] = clone(items);
    saveDb(db);
  }

  function nextId(collection, prefix) {
    let maxNum = 0;
    let width = 0; // v1.1: a new id keeps the width of the collection's ids (JOB-0044 after JOB-0043, DEP-09 after DEP-08)
    const re = new RegExp('^' + prefix + '-(\\d+)$');
    for (const it of peek(collection)) {
      const m = String(it.id || '').match(re);
      if (m) { maxNum = Math.max(maxNum, parseInt(m[1], 10)); width = Math.max(width, m[1].length); }
    }
    return `${prefix}-${String(maxNum + 1).padStart(width || 3, '0')}`;
  }

  let seqCounter = 0;
  function create(collection, record, prefix) {
    const db = loadDb();
    if (!db[collection]) db[collection] = [];
    const newRec = clone(record);
    if (!newRec.id) newRec.id = nextId(collection, prefix || 'REC');
    if (!newRec._created_seq) newRec._created_seq = Date.now() + (++seqCounter) / 1000;
    db[collection].push(newRec);
    saveDb(db);
    return clone(newRec);
  }

  function withNewestFirst(items) {
    return [...items].sort((a, b) => (b._created_seq || 0) - (a._created_seq || 0));
  }

  function update(collection, id, patch) {
    const db = loadDb();
    const list = db[collection] || [];
    const idx = list.findIndex(item => item.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...clone(patch) };
    saveDb(db);
    return clone(list[idx]);
  }

  function remove(collection, id) {
    const db = loadDb();
    db[collection] = (db[collection] || []).filter(item => item.id !== id);
    saveDb(db);
  }

  function removeWhere(collection, predicate) {
    const db = loadDb();
    const before = (db[collection] || []).length;
    db[collection] = (db[collection] || []).filter(it => !predicate(it));
    if (db[collection].length !== before) saveDb(db);
  }

  // ---- Settings ----
  function getSettings() { return clone(loadDb().settings); }
  function peekSettings() { return loadDb().settings; }
  function saveSettings(patch) {
    const db = loadDb();
    db.settings = { ...db.settings, ...clone(patch) };
    saveDb(db);
    return clone(db.settings);
  }

  // ---- Demo clock (one clock for every screen) ----
  function getRefDate() {
    const db = loadDb();
    return (db.meta && db.meta.reference_date) || '2026-12-03';
  }
  function setRefDate(dateStr) {
    const db = loadDb();
    db.meta.reference_date = dateStr;
    saveDb(db);
  }
  function getNowTime() {
    const db = loadDb();
    if (db.meta.clock_mode === 'real') {
      const d = new Date();
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    return db.meta.demo_time || '10:30';
  }
  function getNowMinutes() {
    const [h, m] = getNowTime().split(':').map(Number);
    return h * 60 + m;
  }
  function setDemoTime(hhmm, mode) {
    const db = loadDb();
    if (hhmm) db.meta.demo_time = hhmm;
    if (mode) db.meta.clock_mode = mode;
    saveDb(db);
  }
  // Seconds come from the real clock, but two taps in the same demo minute must not sort backwards
  // when the real second wraps (58 then 02). The counter is shared across tabs.
  function nowTimestamp() {
    const base = `${getRefDate()}T${getNowTime()}`;
    const KEY = 'fdms11_clock_ss';
    let last = null;
    try { last = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { last = null; }
    const real = new Date().getSeconds();
    let ss = real;
    if (last && last.base === base && Number.isFinite(last.ss) && real <= last.ss) ss = Math.min(59, last.ss + 1);
    try { localStorage.setItem(KEY, JSON.stringify({ base, ss })); } catch (e) { /* private mode */ }
    return `${base}:${String(ss).padStart(2, '0')}`;
  }

  // A reset can restore identical JSON. Give it a separate event so every open phone still logs out.
  const RESET_KEY = 'fdms11_prototype_reset';
  function resetDemoData() {
    shadow = null;
    cache = migrateDb(clone(global.FDMS_SEED_DATA || {}));
    version++;
    flush();
    Object.keys(localStorage).filter(key => key.startsWith('fdms11_app_outbox:'))
      .forEach(key => localStorage.removeItem(key));
    localStorage.setItem(RESET_KEY, String(Number(localStorage.getItem(RESET_KEY) || 0) + 1));
    window.dispatchEvent(new Event(RESET_KEY));
    return cache;
  }

  function clearAllData() {
    const db = loadDb();
    const seed = clone(global.FDMS_SEED_DATA || {});
    const retainedAdmins = (seed.admins || []).filter(a => a.id === 'ADM-000');
    const cleared = {
      admins: retainedAdmins,
      roles: clone(seed.roles || []),
      licenceCategories: clone(seed.licenceCategories || []),
      tripTypes: (seed.tripTypes || []).filter(t => t.is_protected),
      documentTypes: clone(seed.documentTypes || []),
      notificationTemplates: clone(seed.notificationTemplates || []),
      rolePermissions: clone(seed.rolePermissions || []),
      // v1.1: the built-in General department and the vehicle-type list stay, like the other lookups
      departments: (seed.departments || []).filter(d => d.is_system),
      vehicleTypes: clone(seed.vehicleTypes || []),
      settings: clone(db.settings || DEFAULT_SETTINGS),
      meta: { ...(db.meta || {}), cleared_all: true }
    };
    ['users', 'driverProfiles', 'vehicles', 'vehicleDocuments', 'locations', 'employeeGroups', 'employeeGroupMembers', 'routes', 'routeStops',
      'timetables', 'timetableDays', 'timetableStops', 'timetablePassengers', 'driverAssignments', 'emergencyOnCallRosters', 'driverLeaves',
      'dailyTransportRuns', 'dailyTransportRunStops', 'dailyTransportRunPassengers', 'dailyTransportRunDelays', 'jobs', 'jobPickupPoints',
      'jobTasks', 'jobStatusLogs', 'jobDelays', 'vehicleRequests', 'vehicleIssues', 'vehicleOdometerLogs', 'driverAvailabilityLogs',
      'notifications', 'activityLogs', 'vehicleReplacements', 'driverReleases', 'onCallCallouts', 'employeeAbsences', 'vehicleServices',
      'notificationDeliveries', 'requestEvents', 'outsideBookings', 'tripChangeRequests', 'driverBreaks', 'vehicleCustodyLogs', 'bringBackRequests',
      'locationPings'].forEach(k => { cleared[k] = []; });
    cache = migrateDb(cleared);
    version++;
    flush();
    return cache;
  }

  function exportDemoJson() { return JSON.stringify(loadDb(), null, 2); }

  function importDemoJson(jsonString) {
    const parsed = JSON.parse(jsonString);
    for (const k of ['admins', 'users', 'driverProfiles', 'vehicles', 'locations', 'routes', 'timetables', 'jobs', 'vehicleRequests']) {
      if (!Array.isArray(parsed[k])) throw new Error(`This file is not an FDMS demo backup ("${k}" is missing).`);
    }
    cache = migrateDb(parsed);
    version++;
    flush();
    return parsed;
  }

  function paginate(items, page = 1, pageSize = 10) {
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const startIdx = (currentPage - 1) * pageSize;
    return {
      items: items.slice(startIdx, startIdx + pageSize), total, page: currentPage, pageSize, totalPages,
      start: total === 0 ? 0 : startIdx + 1, end: Math.min(startIdx + pageSize, total)
    };
  }

  // ---- Lookups ----
  function getUserFullName(userId) {
    const u = peek('users').find(x => x.id === userId);
    return u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '—';
  }

  function getDriverWithUser(driverId) {
    const drv = peek('driverProfiles').find(d => d.id === driverId);
    if (!drv) return null;
    const usr = peek('users').find(u => u.id === drv.user_id);
    if (!usr) return null;
    return clone({
      ...drv, user: usr,
      full_name: [usr.first_name, usr.last_name].filter(Boolean).join(' '),
      employee_id: usr.employee_id, email: usr.email, phone: usr.phone, account_status: usr.status
    });
  }

  function getDriverName(driverId) {
    if (!driverId) return '—';
    const drv = peek('driverProfiles').find(d => d.id === driverId);
    return drv ? getUserFullName(drv.user_id) : '—';
  }

  function getAllDriversWithUsers() {
    return peek('driverProfiles').map(d => getDriverWithUser(d.id)).filter(Boolean);
  }

  function isPartTime(driverOrId) {
    const d = typeof driverOrId === 'string' ? peek('driverProfiles').find(x => x.id === driverOrId) : driverOrId;
    return !!(d && /part-time|production/i.test(d.driver_type || ''));
  }

  function getLocationName(locId) {
    const l = peek('locations').find(x => x.id === locId);
    return l ? l.name : '—';
  }
  function getVehicleLabel(vehId) {
    const v = peek('vehicles').find(x => x.id === vehId);
    return v ? `${v.make} ${v.model}` : '—';
  }
  function getVehicleFullLabel(vehId) {
    const v = peek('vehicles').find(x => x.id === vehId);
    return v ? `${v.registration_number} · ${v.make} ${v.model}` : '—';
  }
  function getTripTypeName(typeId) {
    const t = peek('tripTypes').find(x => x.id === typeId);
    return t ? t.name : '—';
  }
  function getGroupName(groupId) {
    const g = peek('employeeGroups').find(x => x.id === groupId);
    return g ? g.name : '—';
  }

  function daysBetween(dateA, dateB) {
    const a = new Date(dateA + 'T00:00:00');
    const b = new Date(dateB + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  function getDocumentType(name, ownerType) {
    return peek('documentTypes').find(t => t.name === name && (!ownerType || t.applies_to === ownerType)) || null;
  }

  function getDocumentExpiryInfo(doc) {
    if (!doc || !doc.expiry_date) return { daysLeft: null, status: 'Valid' };
    const diff = daysBetween(getRefDate(), doc.expiry_date);
    const t = getDocumentType(doc.document_type, doc.owner_type);
    const remind = (t && t.reminder_days) || (peekSettings().expiry_reminder_days || 30);
    let status = 'Valid';
    if (diff < 0) status = 'Expired';
    else if (diff === 0) status = 'Expiring today';
    else if (diff <= remind) status = 'Expiring soon';
    return { daysLeft: diff, status };
  }

  // Documents whose type blocks the owner when expired.
  function getBlockingExpiredDocs(ownerType, ownerId, onDate) {
    const date = onDate || getRefDate();
    return peek('vehicleDocuments').filter(d => d.owner_type === ownerType && d.owner_id === ownerId && d.is_current && d.expiry_date && d.expiry_date < date)
      .filter(d => {
        const t = getDocumentType(d.document_type, ownerType);
        return t ? t.blocks_when_expired !== false : true;
      });
  }

  function getOpenVehicleIssues(vehicleId) {
    return peek('vehicleIssues').filter(i => i.vehicle_id === vehicleId && i.status === 'Open').map(clone);
  }

  function getVehicleMotorability(vehicleId) {
    const openIssues = getOpenVehicleIssues(vehicleId);
    const blockingIssues = openIssues.filter(i => i.motorability === 'Not Motorable');
    return { motorable: blockingIssues.length === 0, blockingIssues, openIssues };
  }

  function getVehicleEligibility(vehicleId, onDate) {
    const v = peek('vehicles').find(x => x.id === vehicleId);
    if (!v) return { eligible: false, reasons: ['Vehicle not found'] };
    const date = onDate || getRefDate();
    const reasons = [];
    if (v.status === 'Under Maintenance') {
      if (!v.maintenance_until || date <= v.maintenance_until) reasons.push(v.maintenance_until ? `In workshop until ${v.maintenance_until}` : 'In workshop');
    } else if (v.status !== 'Active') {
      reasons.push(`Status is ${v.status}`);
    }
    const mot = getVehicleMotorability(vehicleId);
    if (!mot.motorable) reasons.push(`Not motorable (${mot.blockingIssues.map(i => i.issue_number).join(', ')})`);
    getBlockingExpiredDocs('Vehicle', vehicleId, date).forEach(d => reasons.push(`${d.document_type} expired`));
    return { eligible: reasons.length === 0, reasons };
  }

  function hasDriverLeaveOnDate(driverId, dateStr) {
    return peek('driverLeaves').find(l => l.driver_id === driverId && l.status === 'Active' && dateStr >= l.from_date && dateStr <= l.to_date) || null;
  }

  function isoWeekday(dateStr) {
    const d = new Date(dateStr + 'T00:00:00').getDay();
    return d === 0 ? 7 : d;
  }

  function isDriverWeeklyOff(driverId, dateStr) {
    const d = peek('driverProfiles').find(x => x.id === driverId);
    return !!(d && Array.isArray(d.weekly_off_days) && d.weekly_off_days.includes(isoWeekday(dateStr)));
  }

  function getDriverEligibility(driverId, requiredLicenceCategory, checkDate) {
    const d = getDriverWithUser(driverId);
    if (!d) return { eligible: false, reasons: ['Driver not found'] };
    const reasons = [];
    const date = checkDate || getRefDate();
    if (d.account_status !== 'Active') reasons.push(`Account is ${d.account_status}`);
    if (d.is_restricted) reasons.push(`Restricted: ${d.restriction_reason || 'set by admin'}`);
    if (d.licence_expiry_date && d.licence_expiry_date < date) reasons.push(`Licence expired on ${d.licence_expiry_date}`);
    getBlockingExpiredDocs('Driver', driverId, date).filter(x => x.document_type !== 'Driving Licence').forEach(x => reasons.push(`${x.document_type} expired`));
    if (requiredLicenceCategory && !(d.licence_categories || []).includes(requiredLicenceCategory)) reasons.push(`Needs ${requiredLicenceCategory} licence`);
    if (checkDate && hasDriverLeaveOnDate(driverId, checkDate)) reasons.push(`On leave`);
    if (checkDate && isDriverWeeklyOff(driverId, checkDate)) reasons.push(`Weekly off`);
    return { eligible: reasons.length === 0, reasons };
  }

  // Live status follows the demo clock (see OpsService).
  function getDriverLiveStatus(driverId, dateStr, timeHHMM) {
    if (global.OpsService) return global.OpsService.getDriverStatusAt(driverId, dateStr, timeHHMM).label;
    return 'Available';
  }
  function getVehicleLiveStatus(vehicleId, dateStr, timeHHMM) {
    if (global.OpsService) return global.OpsService.getVehicleStatusAt(vehicleId, dateStr, timeHHMM).label;
    return 'Free';
  }

  function getUserGroup(userId, onDate) {
    const date = onDate || getRefDate();
    const mem = peek('employeeGroupMembers').find(m => m.user_id === userId && (!m.from_date || m.from_date <= date) && (!m.to_date || m.to_date >= date));
    if (!mem) return null;
    return getById('employeeGroups', mem.group_id);
  }

  // Settings → Roles & permissions decide which roles get staff transport and vehicle requests.
  function roleCan(role, perm) {
    const rp = (peek('rolePermissions') || []).find(r => r.role === role);
    return !!(rp && rp.permissions && rp.permissions[perm]);
  }

  function getSites() {
    return peek('locations').filter(l => l.type === 'Work site' && l.status === 'Active').map(clone);
  }

  global.StorageService = {
    init, getDb, getVersion, getAll, peek, withNewestFirst, getById, setCollection, nextId, create, update, remove, removeWhere, batch,
    getSettings, peekSettings, saveSettings,
    getRefDate, setRefDate, getNowTime, getNowMinutes, setDemoTime, nowTimestamp,
    RESET_KEY, resetDemoData, clearAllData, exportDemoJson, importDemoJson, paginate,
    getUserFullName, getDriverWithUser, getDriverName, getAllDriversWithUsers, isPartTime,
    getLocationName, getVehicleLabel, getVehicleFullLabel, getTripTypeName, getGroupName,
    daysBetween, getDocumentType, getDocumentExpiryInfo, getBlockingExpiredDocs, getOpenVehicleIssues, getVehicleMotorability, getVehicleEligibility,
    hasDriverLeaveOnDate, isoWeekday, isDriverWeeklyOff, getDriverEligibility, getDriverLiveStatus, getVehicleLiveStatus, getUserGroup, getSites, roleCan,
    // Mobile app (Dec 2026, S04): offline shadow
    setShadow, isShadow
  };
})(window);
