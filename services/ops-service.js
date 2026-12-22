(function (global) {
  'use strict';

  // Operations logic shared by every screen: who is busy when, who can cover, what needs attention.
  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const E = () => global.DailyTransportEngine;
  const tm = (t) => V().timeToMinutes(t);
  const hm = (m) => V().minutesToTime(m);

  // ---- memo, cleared whenever data changes ----
  let memoVersion = -1;
  let memo = {};
  function memoGet(key, fn) {
    const v = S().getVersion() + '|' + S().getRefDate() + '|' + S().getNowTime();
    if (v !== memoVersion) { memo = {}; memoVersion = v; }
    if (!(key in memo)) memo[key] = fn();
    return memo[key];
  }

  function windowOf(startHHMM, endHHMM) {
    const s = tm(startHHMM);
    let e = tm(endHHMM);
    if (s === null || e === null) return null;
    if (e <= s) e += 1440;
    return { start: s, end: e };
  }

  function overlap(a1, a2, b1, b2) { return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1)); }

  // v1.1: a run's passenger count is its names when it has them, else the timetable's expected number (spec 12).
  function runPassengerCount(run) {
    if (!run) return 0;
    if (run.passenger_count > 0) return run.passenger_count;
    if (run.expected_passengers !== undefined && run.expected_passengers !== null) return run.expected_passengers;
    const tt = run.timetable_id ? S().peek('timetables').find(t => t.id === run.timetable_id) : null;
    return tt && tt.expected_passengers ? tt.expected_passengers : 0;
  }

  // ---------------- Duties ----------------
  function jobWindow(j, dateStr) {
    const sDate = (j.planned_start || '').slice(0, 10);
    const s = tm((j.planned_start || '').slice(11, 16));
    const endTs = j.revised_end && j.revised_end.length > 5 ? j.revised_end : (j.expected_end || '');
    let e = tm(endTs.slice(11, 16));
    const eDate = endTs.slice(0, 10);
    if (s === null || e === null) return null;
    e += S().daysBetween(sDate, eDate || sDate) * 1440;
    const shift = S().daysBetween(dateStr, sDate) * 1440;
    return { start: s + shift, end: e + shift };
  }

  function dutyFromRun(r, dateStr) {
    const w = E().getRunWindow(r);
    if (!w) return null;
    const shift = S().daysBetween(dateStr, r.date) * 1440;
    return {
      kind: 'run', id: r.id, ref: r.run_number, title: r.name, date: r.date, driver_id: r.driver_id, vehicle_id: r.vehicle_id,
      start: w.start + shift, end: w.end + shift, status: r.status, is_projected: !!r.is_projected, priority: 'Fixed',
      actual_start: r.actual_start, actual_end: r.actual_end, timetable_id: r.timetable_id, run: r
    };
  }

  function dutyFromJob(j, dateStr) {
    const w = jobWindow(j, dateStr);
    if (!w) return null;
    return {
      kind: 'trip', id: j.id, ref: j.trip_number || j.job_number, title: S().getTripTypeName(j.trip_type_id), date: j.date,
      driver_id: j.driver_id, vehicle_id: j.vehicle_id, start: w.start, end: w.end, status: j.status, is_projected: false,
      priority: j.priority, actual_start: j.actual_start ? j.actual_start.slice(11, 16) : null, actual_end: j.actual_end ? j.actual_end.slice(11, 16) : null, job: j
    };
  }

  // All runs and trips touching a date (including overnight ones from the day before), minutes relative to that date.
  function getDutiesForDate(dateStr) {
    return memoGet('duties|' + dateStr, () => {
      const prev = V().addDaysToDate(dateStr, -1);
      const next = V().addDaysToDate(dateStr, 1);
      const out = [];
      E().getRunsBetween(prev, next).forEach(r => {
        if (r.status === 'Cancelled') return;
        const d = dutyFromRun(r, dateStr);
        if (d && d.end > 0 && d.start < 1440 * 2) out.push(d);
      });
      S().peek('jobs').forEach(j => {
        if (j.status === 'Cancelled' || !j.date || j.date < prev || j.date > next) return;
        if (j.vehicle_mode === 'outside') return; // v1.1: outside vehicles are no duty of our drivers or vehicles
        const d = dutyFromJob(j, dateStr);
        if (d && d.end > 0 && d.start < 1440 * 2) out.push(d);
      });
      return out.sort((a, b) => a.start - b.start);
    });
  }

  function getDriverDuties(driverId, dateStr) {
    return getDutiesForDate(dateStr).filter(d => d.driver_id === driverId && d.start < 1440 && d.end > 0);
  }
  function getVehicleDuties(vehicleId, dateStr) {
    return getDutiesForDate(dateStr).filter(d => d.vehicle_id === vehicleId && d.start < 1440 && d.end > 0);
  }

  function isOpenDuty(d) { return !['Completed', 'Cancelled'].includes(d.status); }

  // ---------------- On-call ----------------
  function shiftWindow(shift) {
    const sh = (S().peekSettings().oncall_shifts || {})[shift] || (shift === 'Night' ? { start: '18:00', end: '06:00' } : { start: '06:00', end: '18:00' });
    return windowOf(sh.start, sh.end);
  }

  function getOnCallAt(dateStr, minutes) {
    const prev = V().addDaysToDate(dateStr, -1);
    return S().peek('emergencyOnCallRosters').filter(o => o.status === 'Active').filter(o => {
      const w = shiftWindow(o.shift);
      if (!w) return false;
      if (o.date === dateStr) return minutes >= w.start && minutes < w.end;
      if (o.date === prev) return minutes + 1440 >= w.start && minutes + 1440 < w.end;
      return false;
    });
  }

  function getDriverOnCallAt(driverId, dateStr, minutes) {
    return getOnCallAt(dateStr, minutes).find(o => o.driver_id === driverId) || null;
  }

  function getReleaseAt(driverId, dateStr, minutes) {
    return S().peek('driverReleases').find(r => r.driver_id === driverId && r.date === dateStr && r.status !== 'Cancelled' && minutes >= tm(r.from_time) && minutes < tm(r.to_time)) || null;
  }

  function getDutyWindow(driver) {
    const d = typeof driver === 'string' ? S().peek('driverProfiles').find(x => x.id === driver) : driver;
    if (!d) return null;
    return windowOf(d.duty_start || '07:00', d.duty_end || '16:00');
  }

  // ---------------- Status at the demo clock ----------------
  function getDriverStatusAt(driverId, dateStr, timeHHMM) {
    const date = dateStr || S().getRefDate();
    const now = timeHHMM ? tm(timeHHMM) : (date === S().getRefDate() ? S().getNowMinutes() : 6 * 60);
    return memoGet(`dst|${driverId}|${date}|${now}`, () => {
      const d = S().getDriverWithUser(driverId);
      if (!d) return { code: 'unavailable', label: 'Unavailable', tone: 'danger', detail: 'Driver not found' };
      const base = S().getDriverEligibility(driverId, null, null);
      if (!base.eligible) return { code: 'unavailable', label: 'Unavailable', tone: 'danger', detail: base.reasons.join(', ') };
      const leave = S().hasDriverLeaveOnDate(driverId, date);
      if (leave) return { code: 'leave', label: 'On leave', tone: 'warning', detail: `${leave.leave_type} leave until ${V().formatDayShort(leave.to_date)}`, leave };
      if (S().isDriverWeeklyOff(driverId, date)) return { code: 'weekly_off', label: 'Weekly off', tone: 'secondary', detail: 'Weekly off day' };

      const duties = getDriverDuties(driverId, date).filter(x => x.status !== 'Cancelled');
      const open = duties.filter(isOpenDuty);
      const driving = open.find(x => x.status === 'On Trip');
      const next = open.filter(x => x.start > now && x.status !== 'On Trip').sort((a, b) => a.start - b.start)[0] || null;
      const nextTxt = next ? `Next: ${next.ref} at ${hm(next.start)}` : '';
      if (driving) {
        const endMin = driving.job && driving.job.revised_end ? (jobWindow({ ...driving.job, expected_end: driving.job.revised_end }, date) || driving).end : driving.end;
        return { code: 'driving', label: 'Driving', tone: 'info', until: hm(endMin), detail: `${driving.ref} · ${driving.title}`, duty: driving, next };
      }
      const brk = date === S().getRefDate() ? currentBreakOf(driverId, now) : null;
      if (brk) {
        const veh = brk.vehicle_id ? S().peek('vehicles').find(v => v.id === brk.vehicle_id) : null;
        const since = (brk.started_at || '').slice(11, 16);
        return { code: 'break', label: 'On break', tone: 'warning', since, until: next ? hm(next.start) : null,
          detail: `${brk.break_type} since ${since} at ${S().getLocationName(brk.location_id)}${veh ? `, with ${veh.registration_number} ${veh.model.replace(/\s*\(.*\)$/, '')}` : ''}${nextTxt ? `. ${nextTxt}` : ''}`, break: brk, next };
      }
      const due = open.find(x => x.start <= now && x.end > now);
      if (due) {
        const late = now - due.start > (S().peekSettings().late_start_minutes || 15);
        return { code: late ? 'late' : 'due', label: late ? 'Not started' : 'Due now', tone: late ? 'danger' : 'info', until: hm(due.end), detail: `${due.ref} was due at ${hm(due.start)}`, duty: due, next };
      }
      const win = getDutyWindow(d);
      const inWindow = win && ((now >= win.start && now < win.end) || (now + 1440 >= win.start && now + 1440 < win.end));
      const onCall = getDriverOnCallAt(driverId, date, now);
      const freeUntil = next ? hm(next.start) : (win && inWindow ? hm(win.end) : null);
      if (inWindow) {
        if (S().isPartTime(d)) {
          const rel = getReleaseAt(driverId, date, now);
          if (rel) return { code: 'free', label: 'Free', tone: 'success', until: rel.to_time, detail: `Released from production until ${rel.to_time}. ${nextTxt}`, next };
          return { code: 'production', label: 'In production', tone: 'purple', until: freeUntil, detail: nextTxt || 'Part-time driver working in production', next };
        }
        return { code: 'free', label: 'Free', tone: 'success', until: freeUntil, detail: nextTxt || `Duty hours ${d.duty_start}–${d.duty_end}`, next };
      }
      if (onCall) return { code: 'on_call', label: 'On call', tone: 'warning', until: shiftWindow(onCall.shift) ? hm(shiftWindow(onCall.shift).end) : null, detail: `${onCall.shift} on-call. ${nextTxt}`, next, onCall };
      const dutyLater = win && now < win.start ? win.start : null;
      const offUntil = [dutyLater, next ? next.start : null].filter(x => x !== null).sort((a, b) => a - b)[0];
      return { code: 'off_duty', label: 'Off duty', tone: 'secondary', until: offUntil !== undefined ? hm(offUntil) : null, detail: [win ? `Duty hours ${d.duty_start}–${d.duty_end}` : '', nextTxt].filter(Boolean).join('. '), next };
    });
  }

  // v1.1: the driver's open break at the demo clock (driverBreaks; spec 10).
  function currentBreakOf(driverId, nowMin) {
    const ref = S().getRefDate();
    return S().peek('driverBreaks').find(b => b.driver_id === driverId && (b.started_at || '').slice(0, 10) === ref && tm((b.started_at || '').slice(11, 16)) <= nowMin
      && (!b.ended_at ? b.status === 'On break' : tm(b.ended_at.slice(11, 16)) > nowMin)) || null;
  }
  // v1.1: break minutes of a driver on a date inside [from, to) minutes, capped at the demo clock for an open break.
  function breakMinutesIn(driverId, dateStr, from, to) {
    const ref = S().getRefDate();
    const cap = dateStr === ref ? S().getNowMinutes() : 1440;
    return S().peek('driverBreaks').filter(b => b.driver_id === driverId && (b.started_at || '').slice(0, 10) === dateStr).reduce((sum, b) => {
      const s = tm(b.started_at.slice(11, 16));
      const e = b.ended_at ? (b.ended_at.slice(0, 10) === dateStr ? tm(b.ended_at.slice(11, 16)) : 1440) : cap;
      return sum + Math.max(0, Math.min(e, to) - Math.max(s, from));
    }, 0);
  }

  function getVehicleStatusAt(vehicleId, dateStr, timeHHMM) {
    const date = dateStr || S().getRefDate();
    const now = timeHHMM ? tm(timeHHMM) : (date === S().getRefDate() ? S().getNowMinutes() : 6 * 60);
    return memoGet(`vst|${vehicleId}|${date}|${now}`, () => {
      const v = S().peek('vehicles').find(x => x.id === vehicleId);
      if (!v) return { code: 'blocked', label: 'Unavailable', tone: 'danger' };
      if (v.status === 'Under Maintenance' && (!v.maintenance_until || date <= v.maintenance_until)) {
        return { code: 'workshop', label: 'In workshop', tone: 'danger', until: v.maintenance_until ? V().formatDayShort(v.maintenance_until) : null, detail: v.other_reason || 'Service / repair' };
      }
      const mot = S().getVehicleMotorability(vehicleId);
      if (!mot.motorable) return { code: 'not_motorable', label: 'Not motorable', tone: 'danger', detail: mot.blockingIssues.map(i => `${i.issue_number} ${i.title}`).join(', ') };
      const elig = S().getVehicleEligibility(vehicleId, date);
      if (!elig.eligible) return { code: 'blocked', label: 'Blocked', tone: 'danger', detail: elig.reasons.join(', ') };
      const duties = getVehicleDuties(vehicleId, date).filter(isOpenDuty);
      const onTrip = duties.find(x => x.status === 'On Trip');
      const next = duties.filter(x => x.start > now && x.status !== 'On Trip').sort((a, b) => a.start - b.start)[0] || null;
      if (onTrip) return { code: 'on_trip', label: 'On trip', tone: 'info', until: hm(onTrip.end), detail: `${onTrip.ref} · ${onTrip.title} · ${S().getDriverName(onTrip.driver_id)}`, duty: onTrip, next };
      const due = duties.find(x => x.start <= now && x.end > now);
      if (due) return { code: 'booked', label: 'Booked now', tone: 'info', until: hm(due.end), detail: `${due.ref} due at ${hm(due.start)}`, duty: due, next };
      return { code: 'free', label: 'Free', tone: 'success', until: next ? hm(next.start) : null, detail: next ? `Next: ${next.ref} at ${hm(next.start)}` : 'Free for the rest of the day', next };
    });
  }

  // ---------------- Conflicts ----------------
  function findConflicts({ vehicleId, driverId, date, start, end, excludeIds = [] }) {
    const out = [];
    if (start === null || end === null || start === undefined || end === undefined) return out;
    const sets = [{ d: date, shift: 0 }];
    if (end > 1440) sets.push({ d: V().addDaysToDate(date, 1), shift: 1440 });
    const seen = new Set();
    sets.forEach(({ d, shift }) => {
      getDutiesForDate(d).forEach(x => {
        if (!isOpenDuty(x) || excludeIds.includes(x.id) || seen.has(x.kind + x.id)) return;
        const xs = x.start + shift;
        const xe = x.end + shift;
        if (!(xs < end && start < xe)) return;
        if (vehicleId && x.vehicle_id === vehicleId) { out.push({ ...x, resource: 'Vehicle', window: `${hm(xs)}–${hm(xe)}` }); seen.add(x.kind + x.id); }
        else if (driverId && x.driver_id === driverId) { out.push({ ...x, resource: 'Driver', window: `${hm(xs)}–${hm(xe)}` }); seen.add(x.kind + x.id); }
      });
    });
    return out;
  }

  // ---------------- Suggestions ----------------
  function suggestDrivers({ date, start, end, licence, vehicleId, excludeIds = [], emergency = false }) {
    const drivers = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active');
    return drivers.map(d => {
      const elig = S().getDriverEligibility(d.id, licence || null, date);
      const reasons = [...elig.reasons];
      const tags = [];
      const conflicts = findConflicts({ driverId: d.id, date, start, end, excludeIds });
      conflicts.forEach(c => reasons.push(`Busy: ${c.ref} ${c.window}`));
      const win = getDutyWindow(d);
      const within = win && start >= win.start && end <= win.end;
      const partTime = S().isPartTime(d);
      let rank = 0;
      const released = partTime && getReleaseAt(d.id, date, start);
      if (!within) { tags.push('Overtime'); rank += 2; }
      if (partTime) {
        rank += 3;
        if (within && !released) tags.push('In production');
        if (released) tags.push('Released');
      }
      const oc = getDriverOnCallAt(d.id, date, start);
      if (oc) { tags.push('On call'); rank -= emergency ? 3 : 1; }
      if (vehicleId && (d.assigned_vehicle_ids || []).includes(vehicleId)) { tags.push('Usual vehicle'); rank -= 0.5; }
      const brk = date === S().getRefDate() ? currentBreakOf(d.id, S().getNowMinutes()) : null;
      if (brk) { tags.push(`On break since ${(brk.started_at || '').slice(11, 16)}`); rank += 1; }
      return { driver: d, ok: reasons.length === 0, reasons, tags, rank, needsRelease: partTime && within && !released, onBreak: !!brk };
    }).sort((a, b) => (b.ok - a.ok) || (a.rank - b.rank) || a.driver.full_name.localeCompare(b.driver.full_name));
  }

  function suggestVehicles({ date, start, end, vClass, pax = 0, weightKg = 0, driverId, excludeIds = [] }) {
    const drv = driverId ? S().getDriverWithUser(driverId) : null;
    return S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).map(v => {
      const elig = S().getVehicleEligibility(v.id, date);
      const reasons = [...elig.reasons];
      const tags = [];
      const cls = v.vehicle_class || 'Passenger';
      if (vClass && vClass !== 'All' && cls !== vClass) reasons.push(`${cls} vehicle`);
      if (pax > 0 && (v.passenger_capacity || 0) < pax) reasons.push(`Only ${v.passenger_capacity || 0} seats for ${pax}`);
      if (weightKg > 0 && v.load_capacity_kg && v.load_capacity_kg < weightKg) reasons.push(`Load limit ${v.load_capacity_kg} kg`);
      if (drv && v.licence_category && !(drv.licence_categories || []).includes(v.licence_category)) reasons.push(`${drv.full_name} has no ${v.licence_category} licence`);
      findConflicts({ vehicleId: v.id, date, start, end, excludeIds }).forEach(c => reasons.push(`Busy: ${c.ref} ${c.window}`));
      const spare = cls === 'Goods' ? (v.load_capacity_kg || 0) - weightKg : (v.passenger_capacity || 0) - pax;
      if (S().getOpenVehicleIssues(v.id).length) tags.push('Open issue');
      return { vehicle: v, ok: reasons.length === 0, reasons, tags, rank: spare };
    }).sort((a, b) => (b.ok - a.ok) || (a.rank - b.rank));
  }

  // ---------------- Unavailability: affected duties ----------------
  function getDriverAffectedDuties(driverId, fromDate, toDate) {
    const rows = [];
    E().getRunsBetween(fromDate, toDate).forEach(r => {
      if (['Completed', 'Cancelled'].includes(r.status)) return;
      const tt = S().peek('timetables').find(t => t.id === r.timetable_id);
      const hisAssignment = tt && S().peek('driverAssignments').some(da => da.driver_id === driverId && da.timetable_id === tt.id && E().assignmentAppliesOn(da, tt, r.date));
      const hisByHand = r.driver_id === driverId;
      if (!hisAssignment && !hisByHand) return;
      const w = E().getRunWindow(r);
      const coverDriver = r.driver_id && r.driver_id !== driverId ? r.driver_id : null;
      rows.push({
        key: `run|${r.id}`, kind: 'run', id: r.id, date: r.date, start: w ? w.start : null, end: w ? w.end : null,
        ref: r.run_number, title: r.name, vehicle_id: r.vehicle_id, timetable_id: r.timetable_id, is_projected: !!r.is_projected,
        locked: r.status === 'On Trip', current_driver_id: r.driver_id, covered_by: coverDriver, cover_source: r.driver_source,
        by_hand: !!(r.overrides && r.overrides.driver), run: r
      });
    });
    S().peek('jobs').forEach(j => {
      if (!j.date || j.date < fromDate || j.date > toDate || ['Completed', 'Cancelled'].includes(j.status)) return;
      const mine = j.driver_id === driverId || (j.original_driver_id === driverId && j.cover_reason === 'leave');
      if (!mine) return;
      const w = jobWindow(j, j.date);
      rows.push({
        key: `trip|${j.id}`, kind: 'trip', id: j.id, date: j.date, start: w ? w.start : null, end: w ? w.end : null,
        ref: j.trip_number || j.job_number, title: S().getTripTypeName(j.trip_type_id), vehicle_id: j.vehicle_id,
        locked: j.status === 'On Trip', current_driver_id: j.driver_id, covered_by: j.driver_id && j.driver_id !== driverId ? j.driver_id : null, job: j
      });
    });
    S().peek('emergencyOnCallRosters').forEach(o => {
      if (o.status !== 'Active' || o.date < fromDate || o.date > toDate) return;
      const mine = o.driver_id === driverId || (o.original_driver_id === driverId && o.cover_reason === 'leave');
      if (!mine) return;
      const w = shiftWindow(o.shift);
      rows.push({
        key: `oncall|${o.id}`, kind: 'oncall', id: o.id, date: o.date, start: w ? w.start : null, end: w ? w.end : null,
        ref: `${o.shift} on-call`, title: 'Emergency on-call', vehicle_id: o.vehicle_id, locked: false,
        current_driver_id: o.driver_id, covered_by: o.driver_id && o.driver_id !== driverId ? o.driver_id : null, roster: o
      });
    });
    return rows.sort((a, b) => a.date.localeCompare(b.date) || (a.start || 0) - (b.start || 0));
  }

  function getVehicleAffectedDuties(vehicleId, fromDate, toDate) {
    const rows = [];
    E().getRunsBetween(fromDate, toDate).forEach(r => {
      if (['Completed', 'Cancelled'].includes(r.status)) return;
      const tt = S().peek('timetables').find(t => t.id === r.timetable_id);
      const planned = tt && tt.vehicle_id === vehicleId;
      if (!planned && r.vehicle_id !== vehicleId) return;
      const w = E().getRunWindow(r);
      const maxOnboard = r.passenger_count || 0;
      rows.push({
        key: `run|${r.id}`, kind: 'run', id: r.id, date: r.date, start: w ? w.start : null, end: w ? w.end : null,
        ref: r.run_number, title: r.name, driver_id: r.driver_id, timetable_id: r.timetable_id, pax: maxPaxOnboard(r) || maxOnboard,
        vClass: 'Passenger', locked: r.status === 'On Trip', current_vehicle_id: r.vehicle_id,
        covered_by: r.vehicle_id && r.vehicle_id !== vehicleId ? r.vehicle_id : null, is_projected: !!r.is_projected, run: r
      });
    });
    S().peek('jobs').forEach(j => {
      if (!j.date || j.date < fromDate || j.date > toDate || ['Completed', 'Cancelled'].includes(j.status)) return;
      const mine = j.vehicle_id === vehicleId || (j.original_vehicle_id === vehicleId && j.cover_reason === 'vehicle');
      if (!mine) return;
      const w = jobWindow(j, j.date);
      rows.push({
        key: `trip|${j.id}`, kind: 'trip', id: j.id, date: j.date, start: w ? w.start : null, end: w ? w.end : null,
        ref: j.trip_number || j.job_number, title: S().getTripTypeName(j.trip_type_id), driver_id: j.driver_id,
        pax: j.passenger_count || 0, weight: j.total_weight_kg || 0, vClass: j.vehicle_class || 'Passenger',
        locked: j.status === 'On Trip', current_vehicle_id: j.vehicle_id, covered_by: j.vehicle_id && j.vehicle_id !== vehicleId ? j.vehicle_id : null, job: j
      });
    });
    S().peek('emergencyOnCallRosters').forEach(o => {
      if (o.status !== 'Active' || o.date < fromDate || o.date > toDate || o.vehicle_id !== vehicleId) return;
      const w = shiftWindow(o.shift);
      rows.push({
        key: `oncall|${o.id}`, kind: 'oncall', id: o.id, date: o.date, start: w ? w.start : null, end: w ? w.end : null,
        ref: `${o.shift} on-call`, title: 'Emergency on-call', driver_id: o.driver_id, pax: 1, vClass: 'Passenger',
        locked: false, current_vehicle_id: o.vehicle_id, covered_by: null, roster: o
      });
    });
    return rows.sort((a, b) => a.date.localeCompare(b.date) || (a.start || 0) - (b.start || 0));
  }

  // Highest number of people on board between any two stops of a run.
  function maxPaxOnboard(run) {
    let pax;
    let stopsCount;
    if (run.is_projected) {
      pax = E().expandTimetablePassengers(run.timetable_id, run.date).map(p => ({ p: Number(p.pickup_stop_seq), d: Number(p.dropoff_stop_seq) }));
      stopsCount = E().ttStops(run.timetable_id).length;
    } else {
      pax = S().peek('dailyTransportRunPassengers').filter(p => p.run_id === run.id).map(p => ({ p: Number(p.pickup_stop_seq), d: Number(p.dropoff_stop_seq) }));
      stopsCount = S().peek('dailyTransportRunStops').filter(s => s.run_id === run.id).length;
    }
    let max = 0;
    for (let i = 1; i <= stopsCount; i++) max = Math.max(max, pax.filter(x => x.p <= i && x.d > i).length);
    return max;
  }

  // Group consecutive dates that use the same choice into one dated record.
  function groupRuns(selections, keyField) {
    const byTt = {};
    selections.forEach(s => { (byTt[s.timetable_id] = byTt[s.timetable_id] || []).push(s); });
    const groups = [];
    Object.keys(byTt).forEach(tt => {
      const list = byTt[tt].sort((a, b) => a.date.localeCompare(b.date));
      let cur = null;
      list.forEach(s => {
        if (cur && cur[keyField] === s[keyField]) { cur.to = s.date; }
        else { cur = { timetable_id: tt, [keyField]: s[keyField], from: s.date, to: s.date }; groups.push(cur); }
      });
    });
    return groups;
  }

  function adminName() {
    const a = global.AuthService ? global.AuthService.getCurrentAdmin() : null;
    return a ? `${a.first_name} ${a.last_name}`.trim() : 'Admin';
  }

  // selections: [{kind, id, date, timetable_id, start, end, cover_driver_id|null}]
  function applyDriverCover({ driverId, leaveId, reason }, selections) {
    const absentName = S().getDriverName(driverId);
    const summary = { covers: 0, trips: 0, oncall: 0, uncovered: 0 };
    S().batch(() => {
      const runSel = selections.filter(s => s.kind === 'run' && s.cover_driver_id);
      groupRuns(runSel, 'cover_driver_id').forEach(g => {
        S().create('driverAssignments', {
          timetable_id: g.timetable_id, driver_id: g.cover_driver_id, from_date: g.from, to_date: g.to,
          assignment_days_mode: 'All timetable days', weekdays: [1, 2, 3, 4, 5, 6, 7], status: 'Published', assignment_type: 'Cover',
          leave_id: leaveId || null, covers_driver_id: driverId, remarks: reason || `Cover for ${absentName}`
        }, 'DA');
        summary.covers++;
        const tt = S().peek('timetables').find(t => t.id === g.timetable_id);
        notifyEvent('cover_assigned', { driver_id: g.cover_driver_id }, `Cover duty: ${tt ? tt.name : ''}`, `You cover ${absentName} on ${tt ? tt.name : 'the run'} from ${V().formatDayShort(g.from)} to ${V().formatDayShort(g.to)}.`);
      });
      // Clear hand changes that still point at the absent driver, so the cover applies.
      selections.filter(s => s.kind === 'run').forEach(s => {
        const r = S().peek('dailyTransportRuns').find(x => x.id === s.id);
        if (r && r.overrides && r.overrides.driver && r.driver_id === driverId) {
          S().update('dailyTransportRuns', r.id, { overrides: { ...r.overrides, driver: false } });
        }
      });
      selections.filter(s => s.kind === 'run' && !s.cover_driver_id).forEach(() => summary.uncovered++);
      selections.filter(s => s.kind === 'trip').forEach(s => {
        const j = S().peek('jobs').find(x => x.id === s.id);
        if (!j) return;
        const patch = { original_driver_id: driverId, cover_reason: 'leave', cover_leave_id: leaveId || null };
        if (s.cover_driver_id) {
          Object.assign(patch, { driver_id: s.cover_driver_id, status: j.vehicle_id ? 'Assigned' : 'Pending Assignment' });
          summary.trips++;
          if (s.needsRelease) createRelease(s.cover_driver_id, j.date, (j.planned_start || '').slice(11, 16), (j.expected_end || '').slice(11, 16), `Covers ${j.trip_number}`, j.id);
          notifyEvent('trip_assigned', { driver_id: s.cover_driver_id }, `Trip ${j.trip_number}`, `${j.trip_number} (${S().getTripTypeName(j.trip_type_id)}) on ${V().formatDayShort(j.date)} is now yours.`);
        } else {
          Object.assign(patch, { driver_id: null, status: 'Pending Assignment' });
          summary.uncovered++;
        }
        S().update('jobs', j.id, patch);
        S().create('jobStatusLogs', { job_id: j.id, time: S().nowTimestamp(), event: s.cover_driver_id ? `Driver changed to ${S().getDriverName(s.cover_driver_id)} (${absentName} on leave)` : `${absentName} on leave: waiting for a driver` }, 'JSL');
      });
      selections.filter(s => s.kind === 'oncall').forEach(s => {
        const o = S().peek('emergencyOnCallRosters').find(x => x.id === s.id);
        if (!o) return;
        S().update('emergencyOnCallRosters', o.id, { driver_id: s.cover_driver_id || null, original_driver_id: driverId, cover_reason: 'leave', cover_leave_id: leaveId || null });
        if (s.cover_driver_id) summary.oncall++; else summary.uncovered++;
      });
      global.ActivityLogService.log('Leave & Cover', 'Cover', `Cover planned for ${absentName}: ${summary.covers} cover assignment(s), ${summary.trips} trip(s), ${summary.oncall} on-call slot(s); ${summary.uncovered} left open`, 'leave', leaveId || null, []);
    });
    E().syncFutureRuns();
    return summary;
  }

  // Leave cancelled or shortened: end covers outside the leave and give duties back.
  function releaseLeaveCovers(leave, { newFrom, newTo, cancelled, giveBack = true }) {
    const today = S().getRefDate();
    const outside = (d) => cancelled || d < newFrom || d > newTo;
    let restored = 0;
    S().batch(() => {
      S().peek('driverAssignments').filter(a => a.leave_id === leave.id && a.status === 'Published').map(a => ({ ...a })).forEach(a => {
        if (cancelled || a.from_date > newTo || a.to_date < newFrom) {
          S().update('driverAssignments', a.id, { status: 'Cancelled', cancel_reason: cancelled ? 'Leave cancelled' : 'Leave shortened' });
        } else {
          S().update('driverAssignments', a.id, { from_date: a.from_date < newFrom ? newFrom : a.from_date, to_date: a.to_date > newTo ? newTo : a.to_date });
        }
      });
      if (giveBack) {
        S().peek('jobs').filter(j => j.cover_leave_id === leave.id && j.date >= today && outside(j.date) && ['Assigned', 'Pending Assignment'].includes(j.status)).map(j => ({ ...j })).forEach(j => {
          S().update('jobs', j.id, { driver_id: j.original_driver_id, status: j.vehicle_id ? 'Assigned' : 'Pending Assignment', cover_leave_id: null, cover_reason: null });
          S().create('jobStatusLogs', { job_id: j.id, time: S().nowTimestamp(), event: `Given back to ${S().getDriverName(j.original_driver_id)} (leave ${cancelled ? 'cancelled' : 'shortened'})` }, 'JSL');
          restored++;
        });
        S().peek('emergencyOnCallRosters').filter(o => o.cover_leave_id === leave.id && o.date >= today && outside(o.date)).map(o => ({ ...o })).forEach(o => {
          S().update('emergencyOnCallRosters', o.id, { driver_id: o.original_driver_id, cover_leave_id: null, cover_reason: null });
          restored++;
        });
      }
    });
    E().syncFutureRuns();
    return restored;
  }

  // selections: [{kind, id, date, timetable_id, replacement_vehicle_id|null}]
  function applyVehicleReplacement({ vehicleId, issueId, reason }, selections) {
    const label = S().getVehicleFullLabel(vehicleId);
    const summary = { replacements: 0, trips: 0, oncall: 0, uncovered: 0 };
    S().batch(() => {
      groupRuns(selections.filter(s => s.kind === 'run' && s.replacement_vehicle_id), 'replacement_vehicle_id').forEach(g => {
        S().create('vehicleReplacements', {
          timetable_id: g.timetable_id, original_vehicle_id: vehicleId, replacement_vehicle_id: g.replacement_vehicle_id,
          from_date: g.from, to_date: g.to, reason: reason || 'Vehicle unavailable', issue_id: issueId || null, status: 'Active', created_by: adminName()
        }, 'VRP');
        summary.replacements++;
      });
      selections.filter(s => s.kind === 'run').forEach(s => {
        const r = S().peek('dailyTransportRuns').find(x => x.id === s.id);
        if (r && r.overrides && r.overrides.vehicle) S().update('dailyTransportRuns', r.id, { overrides: { ...r.overrides, vehicle: false } });
        if (!s.replacement_vehicle_id) summary.uncovered++;
      });
      selections.filter(s => s.kind === 'trip').forEach(s => {
        const j = S().peek('jobs').find(x => x.id === s.id);
        if (!j) return;
        const patch = { original_vehicle_id: vehicleId, cover_reason: 'vehicle', cover_issue_id: issueId || null };
        if (s.replacement_vehicle_id) { Object.assign(patch, { vehicle_id: s.replacement_vehicle_id }); summary.trips++; }
        else { Object.assign(patch, { vehicle_id: null, status: 'Pending Assignment' }); summary.uncovered++; }
        S().update('jobs', j.id, patch);
        S().create('jobStatusLogs', { job_id: j.id, time: S().nowTimestamp(), event: s.replacement_vehicle_id ? `Vehicle changed to ${S().getVehicleFullLabel(s.replacement_vehicle_id)} (${label} unavailable)` : `${label} unavailable: waiting for a vehicle` }, 'JSL');
      });
      selections.filter(s => s.kind === 'oncall').forEach(s => {
        if (s.replacement_vehicle_id) { S().update('emergencyOnCallRosters', s.id, { vehicle_id: s.replacement_vehicle_id, original_vehicle_id: vehicleId }); summary.oncall++; }
        else summary.uncovered++;
      });
      global.ActivityLogService.log('Vehicles', 'Replace', `Replacement planned for ${label}: ${summary.replacements} timetable replacement(s), ${summary.trips} trip(s), ${summary.oncall} on-call slot(s); ${summary.uncovered} left open`, 'vehicle', vehicleId, []);
    });
    E().syncFutureRuns();
    return summary;
  }

  // Vehicle back in service: stop replacements from today.
  function endVehicleReplacements(vehicleId) {
    const today = S().getRefDate();
    const yesterday = V().addDaysToDate(today, -1);
    let ended = 0;
    S().batch(() => {
      S().peek('vehicleReplacements').filter(r => r.original_vehicle_id === vehicleId && r.status === 'Active' && r.to_date >= today).map(r => ({ ...r })).forEach(r => {
        if (r.from_date <= yesterday) S().update('vehicleReplacements', r.id, { to_date: yesterday, ended_early: true });
        else S().update('vehicleReplacements', r.id, { status: 'Cancelled', cancel_reason: 'Vehicle back in service' });
        ended++;
      });
    });
    E().syncFutureRuns();
    return ended;
  }

  function createRelease(driverId, date, from, to, reason, jobId) {
    const rec = S().create('driverReleases', { driver_id: driverId, date, from_time: from, to_time: to, reason, job_id: jobId || null, approved_by: adminName(), status: 'Active' }, 'REL');
    notifyEvent('production_release', { driver_id: driverId }, 'Released from production', `${S().getDriverName(driverId)} is released from production ${from}–${to} on ${V().formatDayShort(date)}: ${reason}. The production manager has been informed.`);
    return rec;
  }

  function logCallout({ rosterId, driverId, vehicleId, date, time, jobId, reason }) {
    const rec = S().create('onCallCallouts', { roster_id: rosterId || null, driver_id: driverId, vehicle_id: vehicleId || null, date, time, job_id: jobId || null, reason: reason || 'Emergency', logged_by: adminName() }, 'OCC');
    return rec;
  }

  // ---------------- Notifications to app users (push/email, simulated) ----------------
  // Mobile app (Dec 2026): also stores to_user_id (a driver_id resolves to the driver's user) and an optional
  // 5th argument related = {type, id}, so the phone can show the user's inbox and open the right screen.
  function notifyEvent(eventKey, recipient, title, message, related) {
    const tpl = S().peek('notificationTemplates').find(t => t.event === eventKey);
    if (tpl && tpl.active === false) return null;
    let to = '';
    let toUserId = null;
    if (recipient && recipient.driver_id) {
      to = S().getDriverName(recipient.driver_id);
      const drv = S().peek('driverProfiles').find(d => d.id === recipient.driver_id);
      toUserId = drv ? drv.user_id : null;
    } else if (recipient && recipient.user_id) {
      to = S().getUserFullName(recipient.user_id);
      toUserId = recipient.user_id;
    } else if (recipient && recipient.label) to = recipient.label;
    const channels = tpl ? tpl.channels : ['Push'];
    const rec = { event: eventKey, to, to_user_id: toUserId, channels, title, message, time: S().nowTimestamp(), status: 'Sent' };
    if (related && related.type) { rec.related_type = related.type; rec.related_id = related.id || null; }
    return S().create('notificationDeliveries', rec, 'NDL');
  }

  // ---------------- Production hours ----------------
  function getDriverDaySummary(driverId, dateStr) {
    const d = S().peek('driverProfiles').find(x => x.id === driverId);
    const ref = S().getRefDate();
    const res = { date: dateStr, driving: 0, inWindow: 0, overtime: 0, production: 0, available: 0, breaks: 0, leave: false, weeklyOff: false, trips: 0 };
    if (!d || dateStr > ref) return res;
    res.leave = !!S().hasDriverLeaveOnDate(driverId, dateStr);
    res.weeklyOff = S().isDriverWeeklyOff(driverId, dateStr);
    const nowCap = dateStr === ref ? S().getNowMinutes() : 1440 * 2;
    const win = getDutyWindow(d);
    const duties = getDriverDuties(driverId, dateStr).filter(x => x.status === 'Completed' || x.status === 'On Trip');
    duties.forEach(x => {
      const s = x.actual_start ? tm(x.actual_start) : x.start;
      let e = x.status === 'On Trip' ? Math.min(nowCap, x.end) : (x.actual_end ? tm(x.actual_end) : x.end);
      if (e < s) e += 1440;
      const mins = Math.max(0, e - s);
      res.driving += mins;
      res.trips++;
      if (win && !res.leave && !res.weeklyOff) res.inWindow += overlap(s, e, win.start, win.end);
    });
    res.overtime = res.driving - res.inWindow;
    res.breaks = breakMinutesIn(driverId, dateStr, 0, Math.min(1440, nowCap));
    if (win && !res.leave && !res.weeklyOff) {
      const winMins = Math.max(0, Math.min(win.end, nowCap) - win.start);
      const breaksInWindow = breakMinutesIn(driverId, dateStr, win.start, Math.min(win.end, nowCap));
      const free = Math.max(0, winMins - res.inWindow - breaksInWindow);
      if (S().isPartTime(d)) res.production = free; else res.available = free;
    }
    return res;
  }

  function getDriverRangeSummary(driverId, fromDate, toDate) {
    const tot = { driving: 0, overtime: 0, production: 0, available: 0, breaks: 0, trips: 0, leaveDays: 0, weeklyOffDays: 0, days: [] };
    V().eachDate(fromDate, toDate).forEach(d => {
      const s = getDriverDaySummary(driverId, d);
      tot.driving += s.driving; tot.overtime += s.overtime; tot.production += s.production; tot.available += s.available; tot.breaks += s.breaks; tot.trips += s.trips;
      if (s.leave) tot.leaveDays++;
      if (s.weeklyOff) tot.weeklyOffDays++;
      tot.days.push(s);
    });
    return tot;
  }

  // ---------------- Needs attention ----------------
  function getAttentionItems() {
    return memoGet('attention', () => {
      const items = [];
      const ref = S().getRefDate();
      const now = S().getNowMinutes();
      const st = S().peekSettings();
      const span = st.planning_days || 7;
      const end = V().addDaysToDate(ref, span);
      const add = (it) => items.push({ severity: 'warning', ...it });

      // 1-2. Runs needing a driver or a vehicle
      E().getRunsBetween(ref, end).forEach(r => {
        if (['Completed', 'Cancelled', 'On Trip'].includes(r.status)) return;
        const isToday = r.date === ref;
        const w = E().getRunWindow(r);
        const runLink = `#/daily-transport/detail/${r.id}`;
        const status = E().getRunAssignmentStatus(r);
        if (status === 'Needs driver' || status === 'Driver unavailable') {
          const veh = S().peek('vehicles').find(v => v.id === r.vehicle_id);
          const sugg = w ? suggestDrivers({ date: r.date, start: w.start, end: w.end, licence: veh ? veh.licence_category : null, vehicleId: r.vehicle_id, excludeIds: [r.id] }) : [];
          const anyOk = sugg.some(x => x.ok);
          const leave = r.original_driver_id ? S().hasDriverLeaveOnDate(r.original_driver_id, r.date) : null;
          add({
            id: `run-driver|${r.id}`, category: 'Runs without a driver', severity: (isToday || !anyOk) ? 'critical' : 'warning', date: r.date,
            time: r.planned_start, title: `${r.name}: ${anyOk ? 'needs a driver' : 'no eligible driver'}`,
            detail: `${V().formatDayShort(r.date)} ${r.planned_start}–${r.planned_end} · ${S().getVehicleLabel(r.vehicle_id)}. ${r.driver_reason ? r.driver_reason.replace(/\.?$/, '.') : ''}${anyOk ? ` Suggested: ${sugg.filter(x => x.ok).slice(0, 2).map(x => x.driver.full_name).join(', ')}.` : ` Nobody with a ${veh ? veh.licence_category : ''} licence is free.`}`,
            action: leave ? { label: 'Plan cover', hash: `#/leave/cover/${leave.id}` } : { label: 'Assign driver', hash: runLink }
          });
        }
        const vc = E().getRunVehicleCheck(r);
        if (!vc.ok) {
          add({
            id: `run-vehicle|${r.id}`, category: 'Runs on a vehicle that cannot be used', severity: 'critical', date: r.date, time: r.planned_start,
            title: `${r.name}: ${S().getVehicleLabel(r.vehicle_id)} cannot be used`, detail: `${V().formatDayShort(r.date)} ${r.planned_start}. ${vc.reasons.join(', ')}.`,
            action: { label: 'Plan replacement', hash: `#/vehicles/replace/${r.vehicle_id}?from=${r.date}` }
          });
        }
        // Not started although due
        if (isToday && w && now > w.start + (st.late_start_minutes || 15) && now < w.end + 60 && r.status === 'Assigned') {
          add({ id: `run-late|${r.id}`, category: 'Not started on time', severity: 'critical', date: r.date, time: r.planned_start, title: `${r.name} has not started`, detail: `Due at ${r.planned_start}. The driver may be offline; call ${S().getDriverName(r.driver_id)} or update progress for him.`, action: { label: 'Open run', hash: runLink } });
        }
      });

      // 3. Trips needing driver/vehicle
      S().peek('jobs').forEach(j => {
        if (!j.date || j.date < ref || j.date > end || ['Completed', 'Cancelled'].includes(j.status)) return;
        if (j.vehicle_mode === 'outside') return; // v1.1: booked by an arranger, never assigned to our drivers
        const link = `#/trip-sheets/detail/${j.id}`;
        const isToday = j.date === ref;
        const t = (j.planned_start || '').slice(11, 16);
        if (!j.driver_id || !j.vehicle_id) {
          add({ id: `trip-assign|${j.id}`, category: 'Trips waiting for assignment', severity: isToday ? 'critical' : 'warning', date: j.date, time: t, title: `${j.trip_number} ${S().getTripTypeName(j.trip_type_id)}: needs a ${!j.driver_id && !j.vehicle_id ? 'driver and vehicle' : (!j.driver_id ? 'driver' : 'vehicle')}`, detail: `${V().formatDayShort(j.date)} ${t}. ${S().getLocationName(j.start_location_id)} → ${S().getLocationName(j.end_location_id)}.`, action: { label: 'Assign', hash: link } });
          return;
        }
        if (j.status === 'On Trip') return;
        const veh = S().peek('vehicles').find(v => v.id === j.vehicle_id);
        const de = S().getDriverEligibility(j.driver_id, veh ? veh.licence_category : null, j.date);
        const ve = S().getVehicleEligibility(j.vehicle_id, j.date);
        if (!de.eligible || !ve.eligible) {
          add({ id: `trip-invalid|${j.id}`, category: 'Trips waiting for assignment', severity: isToday ? 'critical' : 'warning', date: j.date, time: t, title: `${j.trip_number}: ${!de.eligible ? S().getDriverName(j.driver_id) + ' cannot drive' : S().getVehicleLabel(j.vehicle_id) + ' cannot be used'}`, detail: [...de.reasons, ...ve.reasons].join(', '), action: { label: 'Reassign', hash: link } });
        }
        const w = jobWindow(j, j.date);
        if (isToday && w && j.status === 'Assigned' && now > w.start + (st.late_start_minutes || 15) && now < w.end) {
          add({ id: `trip-late|${j.id}`, category: 'Not started on time', severity: 'critical', date: j.date, time: t, title: `${j.trip_number} has not started`, detail: `Due at ${t}. Call ${S().getDriverName(j.driver_id)} or update progress for him.`, action: { label: 'Open trip', hash: link } });
        }
      });

      // 4. On-call gaps
      V().eachDate(ref, V().addDaysToDate(ref, Math.min(span, 7))).forEach(d => {
        ['Day', 'Night'].forEach(shift => {
          const w = shiftWindow(shift);
          if (d === ref && w && shift === 'Day' && now >= w.end) return;
          const slot = S().peek('emergencyOnCallRosters').find(o => o.date === d && o.shift === shift && o.status === 'Active');
          if (!slot || !slot.driver_id || !slot.vehicle_id) {
            add({ id: `oncall|${d}|${shift}`, category: 'On-call gaps', severity: d === ref ? 'critical' : 'warning', date: d, time: w ? hm(w.start) : '', title: `No ${shift.toLowerCase()} on-call ${!slot ? 'driver' : (!slot.driver_id ? 'driver' : 'vehicle')} on ${V().formatDayShort(d)}`, detail: 'Emergency hospital trips need one driver and vehicle on call for the day and one for the night.', action: { label: slot ? 'Fill slot' : 'Add on-call', hash: slot ? `#/rosters?focus=${slot.id}` : `#/rosters/add?date=${d}&shift=${shift}` } });
          } else {
            const de = S().getDriverEligibility(slot.driver_id, null, d);
            if (!de.eligible) add({ id: `oncall-inv|${slot.id}`, category: 'On-call gaps', severity: d === ref ? 'critical' : 'warning', date: d, time: w ? hm(w.start) : '', title: `${shift} on-call ${V().formatDayShort(d)}: ${S().getDriverName(slot.driver_id)} unavailable`, detail: de.reasons.join(', '), action: { label: 'Reassign', hash: `#/rosters?focus=${slot.id}` } });
          }
        });
      });

      // 5. Employees on no run (v1.1: off unless Settings → employees_on_no_run_check; names are optional, spec 12)
      const activeTts = new Set(S().peek('timetables').filter(t => t.status === 'Active').map(t => t.id));
      const mappedGroups = new Set(S().peek('timetablePassengers').filter(p => activeTts.has(p.timetable_id) && p.group_id).map(p => p.group_id));
      const mappedUsers = new Set(S().peek('timetablePassengers').filter(p => activeTts.has(p.timetable_id) && p.user_id).map(p => p.user_id));
      const unmapped = S().peek('users').filter(u => S().roleCan(u.role, 'own_transport') && u.status === 'Active' && u.transport_required).filter(u => {
        if (mappedUsers.has(u.id)) return false;
        return !S().peek('employeeGroupMembers').some(m => m.user_id === u.id && E().membershipActive(m, ref) && mappedGroups.has(m.group_id));
      });
      if (unmapped.length && st.employees_on_no_run_check === true) {
        add({ id: 'unmapped', category: 'Employees not on any run', severity: 'warning', date: ref, time: '', title: `${unmapped.length} staff need transport but are on no run`, detail: unmapped.slice(0, 4).map(u => `${S().getUserFullName(u.id)} (${u.employee_id}, ${S().getLocationName(u.accommodation_id)})`).join(', ') + (unmapped.length > 4 ? '…' : ''), action: { label: 'Review', hash: '#/users?transport=unmapped' } });
      }

      // 6. Documents
      S().peek('vehicleDocuments').filter(d => d.is_current).forEach(d => {
        const info = S().getDocumentExpiryInfo(d);
        if (info.status === 'Valid') return;
        const owner = d.owner_type === 'Vehicle' ? S().getVehicleFullLabel(d.owner_id) : S().getDriverName(d.owner_id);
        add({ id: `doc|${d.id}`, category: 'Documents expiring', severity: info.daysLeft < 0 ? 'critical' : 'warning', date: d.expiry_date, time: '', title: `${d.document_type} ${info.daysLeft < 0 ? 'expired' : `expires in ${info.daysLeft} day(s)`}: ${owner}`, detail: `Expiry ${V().formatDateDisplay(d.expiry_date)}${info.daysLeft < 0 ? '. The ' + d.owner_type.toLowerCase() + ' is blocked until it is renewed.' : ''}`, action: { label: 'Renew', hash: `#/documents/renew/${d.id}` } });
      });

      // 7. Service due
      S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).forEach(v => {
        const kmLeft = v.next_service_km ? v.next_service_km - (v.current_odometer || 0) : null;
        const daysLeft = v.next_service_date ? S().daysBetween(ref, v.next_service_date) : null;
        const dueKm = kmLeft !== null && kmLeft <= (st.service_due_km || 500);
        const dueDate = daysLeft !== null && daysLeft <= (st.service_due_days || 14);
        if (v.status === 'Under Maintenance') return;
        if (dueKm || dueDate) {
          const overdue = (kmLeft !== null && kmLeft < 0) || (daysLeft !== null && daysLeft < 0);
          add({ id: `service|${v.id}`, category: 'Service due', severity: overdue ? 'critical' : 'warning', date: v.next_service_date || ref, time: '', title: `${v.make} ${v.model} service ${overdue ? 'overdue' : 'due soon'}`, detail: [kmLeft !== null ? `${kmLeft.toLocaleString()} km to go (due at ${Number(v.next_service_km).toLocaleString()} km)` : '', daysLeft !== null ? `due ${V().formatDateDisplay(v.next_service_date)}` : ''].filter(Boolean).join(' · '), action: { label: 'Service', hash: `#/vehicles/detail/${v.id}?tab=service` } });
        }
      });

      // 8. Requests
      const pending = S().peek('vehicleRequests').filter(r => r.status === 'Pending');
      pending.forEach(r => add({ id: `req|${r.id}`, category: 'Requests to review', severity: (r.requested_start || '').slice(0, 10) <= ref ? 'critical' : 'info', date: (r.requested_start || '').slice(0, 10), time: (r.requested_start || '').slice(11, 16), title: `${r.request_number}: ${S().getTripTypeName(r.trip_type_id)} for ${S().getUserFullName(r.requester_id)}`, detail: `${V().formatDayShort((r.requested_start || '').slice(0, 10))} ${(r.requested_start || '').slice(11, 16)} · ${r.purpose || ''}`, action: { label: 'Review', hash: `#/vehicle-requests/detail/${r.id}` } }));

      // 9. Missing odometer readings
      S().peek('vehicleOdometerLogs').filter(o => o.date < ref && (o.end_km === null || o.end_km === undefined)).forEach(o => {
        add({ id: `odo|${o.id}`, category: 'Odometer readings missing', severity: 'warning', date: o.date, time: '', title: `${S().getVehicleLabel(o.vehicle_id)}: end-of-day reading missing for ${V().formatDayShort(o.date)}`, detail: `Start ${Number(o.start_km).toLocaleString()} km by ${S().getDriverName(o.driver_id)}. Utilisation for that day is incomplete.`, action: { label: 'Correct', hash: `#/vehicles/detail/${o.vehicle_id}?tab=odometer` } });
      });

      // 10. Major open issues
      S().peek('vehicleIssues').filter(i => i.status === 'Open' && (i.severity === 'Major' || i.severity === 'Critical') && i.motorability !== 'Not Motorable').forEach(i => {
        add({ id: `issue|${i.id}`, category: 'Vehicle issues', severity: 'warning', date: (i.reported_at || '').slice(0, 10), time: '', title: `${i.issue_number} ${S().getVehicleLabel(i.vehicle_id)}: ${i.title}`, detail: `${i.severity}, still usable. Reported by ${i.reported_by_name || '—'}.`, action: { label: 'Open', hash: `#/vehicle-issues/detail/${i.id}` } });
      });

      const order = { critical: 0, warning: 1, info: 2 };
      const weight = { 'Not started on time': 0, 'Runs without a driver': 1, 'Runs on a vehicle that cannot be used': 1, 'Trips waiting for assignment': 2, 'On-call gaps': 3, 'Requests to review': 4, 'Employees not on any run': 5, 'Vehicle issues': 6, 'Documents expiring': 7, 'Service due': 7, 'Odometer readings missing': 8 };
      return items.sort((a, b) => order[a.severity] - order[b.severity] || (weight[a.category] ?? 9) - (weight[b.category] ?? 9) || String(a.date).localeCompare(String(b.date)) || String(a.time).localeCompare(String(b.time)));
    });
  }

  // Unnamed runs: the expected count sits on the pick-up (getting on) or the drop-off (getting off). Start and end stay blank.
  function stopShare(activity, count, named) {
    const a = String(activity || '').toLowerCase();
    const pick = a.includes('pick');
    const drop = a.includes('drop');
    const word = pick ? 'pick-up' : drop ? 'drop-off' : (a === 'start' ? 'start' : a === 'end' ? 'end' : (a || 'stop'));
    if (named) return { on: '', off: '', text: '' };
    const mark = `${count} expected`;
    return { on: pick ? mark : '—', off: drop ? mark : '—', text: `${word}: ${pick || drop ? mark : '—'}` };
  }

  // One projection for the daily chart, its print layout and the Teams text (spec 13).
  function dailyChart(dateStr) {
    const date = dateStr || S().getRefDate();
    const company = (S().peekSettings().company || {}).name || '';
    const runs = E().getRunsBetween(date, date).filter(r => r.status !== 'Cancelled')
      .sort((a, b) => String(a.planned_start).localeCompare(String(b.planned_start)))
      .map(r => {
        const named = (r.passenger_count || 0) > 0;
        const count = runPassengerCount(r);
        const raw = r.is_projected ? E().ttStops(r.timetable_id) : S().peek('dailyTransportRunStops').filter(s => s.run_id === r.id);
        const stops = raw.slice().sort((a, b) => a.sequence - b.sequence).map(s => {
          const share = stopShare(s.activity, count, named);
          return {
            time: s.planned_time, place: S().getLocationName(s.location_id), activity: s.activity, actual: s.actual_time || null,
            on: share.on, off: share.off, text: share.text
          };
        });
        return {
          id: r.id, ref: r.run_number, name: r.name, vehicle_id: r.vehicle_id,
          vehicle: S().getVehicleLabel(r.vehicle_id), driver: r.driver_id ? S().getDriverName(r.driver_id) : 'NO DRIVER',
          start: r.planned_start, end: r.planned_end, status: r.status, named, count,
          label: named ? `${r.passenger_count} employees` : `${count} expected`, stops
        };
      });
    const trips = S().peek('jobs').filter(j => j.date === date && j.status !== 'Cancelled')
      .sort((a, b) => String(a.planned_start).localeCompare(String(b.planned_start)))
      .map(j => ({
        id: j.id, ref: j.trip_number || j.job_number, name: S().getTripTypeName(j.trip_type_id),
        vehicle: S().getVehicleLabel(j.vehicle_id), driver: j.driver_id ? S().getDriverName(j.driver_id) : 'No driver',
        start: (j.planned_start || '').slice(11, 16), end: (j.expected_end || '').slice(11, 16), status: j.status
      }));
    return { date, company, runs, trips };
  }

  function chartShareText(dateStr) {
    const c = dailyChart(dateStr);
    const lines = [`${c.company} transport – ${V().formatDayLong(c.date)}`];
    c.runs.forEach(r => {
      lines.push('');
      lines.push(`${r.start}–${r.end} ${r.name} (${r.ref})`);
      lines.push(`Vehicle: ${r.vehicle}`);
      lines.push(`Driver: ${r.driver}`);
      lines.push(r.label);
      r.stops.forEach(s => lines.push(r.named ? `${s.time} ${s.place}` : `${s.time} ${s.place}, ${s.text}`));
    });
    if (c.trips.length) {
      lines.push('');
      lines.push('Other trips');
      c.trips.forEach(t => lines.push(`${t.start}–${t.end} ${t.ref} ${t.name} — ${t.driver} (${t.vehicle})`));
    }
    return lines.join('\n');
  }

  function getAttentionCounts() {
    const items = getAttentionItems();
    return {
      total: items.length,
      critical: items.filter(i => i.severity === 'critical').length,
      warning: items.filter(i => i.severity === 'warning').length,
      transport: items.filter(i => i.category === 'Runs without a driver' || i.category === 'Runs on a vehicle that cannot be used').length,
      requests: items.filter(i => i.category === 'Requests to review').length
    };
  }

  global.OpsService = {
    windowOf, overlap, getDutiesForDate, getDriverDuties, getVehicleDuties, jobWindow, shiftWindow, getOnCallAt, getDriverOnCallAt,
    getReleaseAt, getDutyWindow, getDriverStatusAt, getVehicleStatusAt, findConflicts, suggestDrivers, suggestVehicles,
    getDriverAffectedDuties, getVehicleAffectedDuties, maxPaxOnboard, applyDriverCover, releaseLeaveCovers, applyVehicleReplacement,
    endVehicleReplacements, createRelease, logCallout, notifyEvent, getDriverDaySummary, getDriverRangeSummary, getAttentionItems, getAttentionCounts,
    // v1.1
    currentBreakOf, breakMinutesIn, runPassengerCount, dailyChart, chartShareText
  };
})(window);
