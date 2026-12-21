(function (global) {
  'use strict';

  // Daily transport engine.
  // Rule for generated runs: a run that has not started always follows its timetable, employee groups,
  // driver assignments (regular or cover) and vehicle replacements. A change made by hand on one run
  // ("Changed for this day") is kept and is never overwritten.

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const NOT_STARTED = ['Assigned', 'Unassigned'];

  function getIsoWeekday(dateStr) { return S().isoWeekday(dateStr); }

  function ttDays(ttId) {
    const rec = S().peek('timetableDays').find(d => d.timetable_id === ttId);
    return rec ? rec.days : [];
  }

  function ttStops(ttId) {
    return S().peek('timetableStops').filter(s => s.timetable_id === ttId).sort((a, b) => a.sequence - b.sequence);
  }

  function getActiveTimetablesForDate(dateStr) {
    const weekday = getIsoWeekday(dateStr);
    const matching = S().peek('timetables').filter(tt => {
      if (tt.status !== 'Active') return false;
      if (tt.valid_from && dateStr < tt.valid_from) return false;
      if (tt.valid_to && dateStr > tt.valid_to) return false;
      return ttDays(tt.id).includes(weekday);
    });
    const replaced = new Set(matching.filter(t => t.timetable_type === 'Alternate' && t.replaces_timetable_id).map(t => t.replaces_timetable_id));
    return matching.filter(t => !replaced.has(t.id));
  }

  function membershipActive(m, date) {
    return (!m.from_date || m.from_date <= date) && (!m.to_date || m.to_date >= date);
  }

  function getEmployeeAbsence(userId, date) {
    return S().peek('employeeAbsences').find(a => a.user_id === userId && a.status !== 'Cancelled' && date >= a.from_date && date <= a.to_date) || null;
  }

  // Employees on a timetable for a date. Absent employees are left out unless includeAbsent is set.
  function expandTimetablePassengers(timetableId, dateStr, opts = {}) {
    const date = dateStr || S().getRefDate();
    const assignments = S().peek('timetablePassengers').filter(tp => tp.timetable_id === timetableId);
    const members = S().peek('employeeGroupMembers');
    const users = S().peek('users');
    const stops = ttStops(timetableId);
    const seen = new Set();
    const out = [];

    const push = (usr, a, groupId) => {
      if (!usr || usr.status !== 'Active' || seen.has(usr.id)) return;
      seen.add(usr.id);
      const pickupStop = (a.pickup_stop_id && stops.find(s => s.id === a.pickup_stop_id)) || stops.find(s => Number(s.sequence) === Number(a.pickup_stop_seq));
      const dropStop = (a.dropoff_stop_id && stops.find(s => s.id === a.dropoff_stop_id)) || stops.find(s => Number(s.sequence) === Number(a.dropoff_stop_seq));
      const absence = getEmployeeAbsence(usr.id, date);
      if (absence && !opts.includeAbsent) return;
      out.push({
        user_id: usr.id, group_id: groupId, route_id: a.route_id,
        pickup_stop_seq: pickupStop ? pickupStop.sequence : a.pickup_stop_seq,
        dropoff_stop_seq: dropStop ? dropStop.sequence : a.dropoff_stop_seq,
        pickup_stop_id: pickupStop ? pickupStop.id : null, dropoff_stop_id: dropStop ? dropStop.id : null,
        pickup_location_id: pickupStop ? pickupStop.location_id : null, dropoff_location_id: dropStop ? dropStop.location_id : null,
        pickup_time: pickupStop ? pickupStop.planned_time : '—', dropoff_time: dropStop ? dropStop.planned_time : '—',
        absent: !!absence, absence_reason: absence ? absence.reason : ''
      });
    };

    for (const a of assignments) {
      if (a.target_type === 'Group' && a.group_id) {
        members.filter(m => m.group_id === a.group_id && membershipActive(m, date))
          .forEach(m => push(users.find(u => u.id === m.user_id), a, a.group_id));
      } else if (a.target_type === 'Individual' && a.user_id) {
        push(users.find(u => u.id === a.user_id), a, null);
      }
    }
    return out;
  }

  function assignmentAppliesOn(da, tt, dateStr) {
    if (da.status !== 'Published') return false;
    if (dateStr < da.from_date || dateStr > da.to_date) return false;
    const wd = getIsoWeekday(dateStr);
    if (!ttDays(tt.id).includes(wd)) return false;
    if (da.assignment_days_mode === 'Selected days' && !(da.weekdays || []).includes(wd)) return false;
    return true;
  }

  function resolveVehicle(tt, dateStr) {
    const rep = S().peek('vehicleReplacements').find(r => r.timetable_id === tt.id && r.status === 'Active' && dateStr >= r.from_date && dateStr <= r.to_date);
    return rep ? { vehicle_id: rep.replacement_vehicle_id, replacement_id: rep.id } : { vehicle_id: tt.vehicle_id, replacement_id: null };
  }

  // Cover assignments win over the regular one. Drivers on leave, on weekly off or without the licence are skipped.
  function resolveDriver(tt, dateStr, vehicleId) {
    const veh = S().peek('vehicles').find(v => v.id === (vehicleId || tt.vehicle_id));
    const lic = veh ? veh.licence_category : null;
    const das = S().peek('driverAssignments').filter(da => da.timetable_id === tt.id && assignmentAppliesOn(da, tt, dateStr));
    const covers = das.filter(d => d.assignment_type === 'Cover');
    const regulars = das.filter(d => d.assignment_type !== 'Cover');
    const regular = regulars[0] || null;
    for (const da of [...covers, ...regulars]) {
      const elig = S().getDriverEligibility(da.driver_id, lic, dateStr);
      if (elig.eligible) {
        return { driver_id: da.driver_id, assignment_id: da.id, source: da.assignment_type === 'Cover' ? 'Cover' : 'Regular', regular_driver_id: regular ? regular.driver_id : da.driver_id, reason: '' };
      }
    }
    const planned = covers[0] || regular;
    let reason = 'No driver assigned in Driver Assignment';
    if (planned) reason = `${S().getDriverName(planned.driver_id)}: ${S().getDriverEligibility(planned.driver_id, lic, dateStr).reasons.join(', ')}`;
    return { driver_id: null, assignment_id: null, source: null, regular_driver_id: regular ? regular.driver_id : null, reason };
  }

  function buildPlan(tt, dateStr) {
    const stops = ttStops(tt.id);
    const veh = resolveVehicle(tt, dateStr);
    const drv = resolveDriver(tt, dateStr, veh.vehicle_id);
    // A driver who also has staff transport is left off the run they are driving that day.
    const drvUser = drv.driver_id ? ((S().peek('driverProfiles').find(d => d.id === drv.driver_id) || {}).user_id || null) : null;
    const passengers = expandTimetablePassengers(tt.id, dateStr).filter(p => !drvUser || p.user_id !== drvUser);
    const absent = expandTimetablePassengers(tt.id, dateStr, { includeAbsent: true }).filter(p => p.absent);
    return {
      stops, passengers, absent_count: absent.length,
      vehicle_id: veh.vehicle_id, replacement_id: veh.replacement_id,
      driver_id: drv.driver_id, driver_source: drv.source, assignment_id: drv.assignment_id,
      regular_driver_id: drv.regular_driver_id, driver_reason: drv.reason,
      planned_start: stops.length ? stops[0].planned_time : null,
      planned_end: stops.length ? stops[stops.length - 1].planned_time : null
    };
  }

  function nextRunNumber(dateStr) {
    const compact = dateStr.replace(/-/g, '');
    let max = 0;
    S().peek('dailyTransportRuns').filter(r => r.date === dateStr).forEach(r => {
      const m = String(r.run_number || '').match(/-(\d+)$/);
      if (m) max = Math.max(max, Number(m[1]));
    });
    return `RUN-${compact}-${String(max + 1).padStart(2, '0')}`;
  }

  function writeStops(runId, plan) {
    S().removeWhere('dailyTransportRunStops', s => s.run_id === runId);
    plan.stops.forEach(st => {
      S().create('dailyTransportRunStops', {
        run_id: runId, sequence: st.sequence, location_id: st.location_id, activity: st.activity,
        planned_time: st.planned_time, actual_time: null, status: 'Pending', remarks: st.remarks || '',
        pickup_count: plan.passengers.filter(p => Number(p.pickup_stop_seq) === Number(st.sequence)).length,
        dropoff_count: plan.passengers.filter(p => Number(p.dropoff_stop_seq) === Number(st.sequence)).length
      }, 'DRS');
    });
  }

  function writePassengers(runId, plan) {
    S().removeWhere('dailyTransportRunPassengers', p => p.run_id === runId);
    plan.passengers.forEach(p => {
      S().create('dailyTransportRunPassengers', {
        run_id: runId, user_id: p.user_id, group_id: p.group_id,
        pickup_stop_seq: p.pickup_stop_seq, dropoff_stop_seq: p.dropoff_stop_seq
      }, 'DRP');
    });
  }

  function recountStops(runId) {
    const pax = S().peek('dailyTransportRunPassengers').filter(p => p.run_id === runId);
    S().peek('dailyTransportRunStops').filter(s => s.run_id === runId).forEach(s => {
      const pc = pax.filter(p => Number(p.pickup_stop_seq) === Number(s.sequence)).length;
      const dc = pax.filter(p => Number(p.dropoff_stop_seq) === Number(s.sequence)).length;
      if (s.pickup_count !== pc || s.dropoff_count !== dc) S().update('dailyTransportRunStops', s.id, { pickup_count: pc, dropoff_count: dc });
    });
  }

  function createRunRecordForTimetableDate(tt, dateStr) {
    const plan = buildPlan(tt, dateStr);
    if (!plan.stops.length) return null;
    return S().batch(() => {
      const run = S().create('dailyTransportRuns', {
        run_number: nextRunNumber(dateStr), date: dateStr, timetable_id: tt.id, name: tt.name, run_type: tt.run_type,
        vehicle_id: plan.vehicle_id, replacement_id: plan.replacement_id,
        driver_id: plan.driver_id, driver_source: plan.driver_source, assignment_id: plan.assignment_id,
        original_driver_id: plan.regular_driver_id, driver_reason: plan.driver_reason,
        assignment_history: [], overrides: { driver: false, vehicle: false, times: false, passengers: false },
        planned_start: plan.planned_start, planned_end: plan.planned_end, actual_start: null, actual_end: null,
        status: plan.driver_id ? 'Assigned' : 'Unassigned', passenger_count: plan.passengers.length, absent_count: plan.absent_count,
        cancel_reason: '', expected_passengers: tt.expected_passengers ?? null // v1.1: runs without names use the expected count
      }, 'RUN');
      writeStops(run.id, plan);
      writePassengers(run.id, plan);
      return run;
    });
  }

  function stopsSignature(stops) {
    return stops.map(s => `${s.sequence}|${s.location_id}|${s.activity}|${s.planned_time}`).join(';');
  }
  function paxSignature(list) {
    return list.map(p => `${p.user_id}|${p.pickup_stop_seq}|${p.dropoff_stop_seq}`).sort().join(';');
  }

  // Bring one not-started run in line with its plan.
  function syncRun(run) {
    if (!NOT_STARTED.includes(run.status)) return false;
    const tt = S().peek('timetables').find(t => t.id === run.timetable_id);
    const ov = run.overrides || {};
    const stillRuns = tt && getActiveTimetablesForDate(run.date).some(t => t.id === tt.id);
    if (!stillRuns) {
      const anyOverride = ov.driver || ov.vehicle || ov.times || ov.passengers;
      if (!anyOverride) {
        S().removeWhere('dailyTransportRunStops', s => s.run_id === run.id);
        S().removeWhere('dailyTransportRunPassengers', p => p.run_id === run.id);
        S().remove('dailyTransportRuns', run.id);
      } else {
        S().update('dailyTransportRuns', run.id, { status: 'Cancelled', cancel_reason: 'The timetable no longer runs on this date.' });
      }
      return true;
    }
    const plan = buildPlan(tt, run.date);
    const patch = {};
    let changed = false;
    const set = (k, v) => { if (JSON.stringify(run[k] ?? null) !== JSON.stringify(v ?? null)) { patch[k] = v; changed = true; } };

    set('name', tt.name);
    set('run_type', tt.run_type);
    if (!ov.vehicle) { set('vehicle_id', plan.vehicle_id); set('replacement_id', plan.replacement_id); }
    if (!ov.driver) {
      set('driver_id', plan.driver_id); set('driver_source', plan.driver_source); set('assignment_id', plan.assignment_id);
      set('driver_reason', plan.driver_reason);
    }
    set('original_driver_id', plan.regular_driver_id);
    set('absent_count', plan.absent_count);
    set('expected_passengers', tt.expected_passengers ?? null);

    let stopsChanged = false;
    if (!ov.times) {
      const cur = S().peek('dailyTransportRunStops').filter(s => s.run_id === run.id).sort((a, b) => a.sequence - b.sequence);
      if (stopsSignature(cur) !== stopsSignature(plan.stops)) {
        writeStops(run.id, plan);
        stopsChanged = true;
        set('planned_start', plan.planned_start);
        set('planned_end', plan.planned_end);
      }
    }
    if (!ov.passengers) {
      const cur = S().peek('dailyTransportRunPassengers').filter(p => p.run_id === run.id);
      if (stopsChanged || paxSignature(cur) !== paxSignature(plan.passengers)) {
        writePassengers(run.id, plan);
        set('passenger_count', plan.passengers.length);
        recountStops(run.id);
        changed = true;
      }
    }
    const driverNow = patch.driver_id !== undefined ? patch.driver_id : run.driver_id;
    set('status', driverNow ? 'Assigned' : 'Unassigned');
    if (changed) S().update('dailyTransportRuns', run.id, patch);
    return changed;
  }

  // Called before every screen: keeps today's and tomorrow's runs generated and all future runs in line with the plan.
  function syncFutureRuns() {
    const ref = S().getRefDate();
    return S().batch(() => {
      let changes = 0;
      [ref, V().addDaysToDate(ref, 1)].forEach(d => {
        getActiveTimetablesForDate(d).forEach(tt => {
          if (!S().peek('dailyTransportRuns').some(r => r.date === d && r.timetable_id === tt.id)) {
            if (createRunRecordForTimetableDate(tt, d)) changes++;
          }
        });
      });
      S().peek('dailyTransportRuns').filter(r => r.date >= ref && NOT_STARTED.includes(r.status)).map(r => ({ ...r }))
        .forEach(r => { if (syncRun(r)) changes++; });
      return changes;
    });
  }

  function regenerateRunsForDate(dateStr) {
    let createdCount = 0;
    let updatedCount = 0;
    S().batch(() => {
      getActiveTimetablesForDate(dateStr).forEach(tt => {
        const existing = S().peek('dailyTransportRuns').find(r => r.date === dateStr && r.timetable_id === tt.id);
        if (existing) { if (syncRun({ ...existing })) updatedCount++; }
        else if (createRunRecordForTimetableDate(tt, dateStr)) createdCount++;
      });
    });
    return { createdCount, updatedCount };
  }

  function projectedRun(tt, d) {
    const plan = buildPlan(tt, d);
    if (!plan.stops.length) return null;
    return {
      id: `PROJ__${tt.id}__${d}`, is_projected: true,
      run_number: `${tt.code}-${d.slice(5).replace('-', '')}`,
      date: d, timetable_id: tt.id, name: tt.name, run_type: tt.run_type,
      vehicle_id: plan.vehicle_id, replacement_id: plan.replacement_id,
      driver_id: plan.driver_id, driver_source: plan.driver_source, assignment_id: plan.assignment_id,
      original_driver_id: plan.regular_driver_id, driver_reason: plan.driver_reason,
      assignment_history: [], overrides: {},
      planned_start: plan.planned_start, planned_end: plan.planned_end, actual_start: null, actual_end: null,
      status: plan.driver_id ? 'Assigned' : 'Unassigned', passenger_count: plan.passengers.length, absent_count: plan.absent_count, cancel_reason: '',
      expected_passengers: tt.expected_passengers ?? null
    };
  }

  // Runs that are not generated yet, for the planning window (or a given range).
  function getProjectedUpcomingOccurrences(daysAhead, fromDate) {
    const ref = S().getRefDate();
    const span = daysAhead || S().peekSettings().planning_days || 7;
    const start = fromDate || V().addDaysToDate(ref, 1);
    const end = V().addDaysToDate(ref, span);
    return getProjectedBetween(start, end);
  }

  function getProjectedBetween(fromDate, toDate) {
    const out = [];
    V().eachDate(fromDate, toDate).forEach(d => {
      getActiveTimetablesForDate(d).forEach(tt => {
        if (S().peek('dailyTransportRuns').some(r => r.date === d && r.timetable_id === tt.id)) return;
        const p = projectedRun(tt, d);
        if (p) out.push(p);
      });
    });
    return out;
  }

  // Generated + not-yet-generated runs for a date range.
  function getRunsBetween(fromDate, toDate) {
    const persisted = S().peek('dailyTransportRuns').filter(r => r.date >= fromDate && r.date <= toDate).map(r => ({ ...r }));
    const ref = S().getRefDate();
    const projFrom = fromDate > ref ? fromDate : ref;
    const projected = projFrom <= toDate ? getProjectedBetween(projFrom, toDate) : [];
    return [...persisted, ...projected].sort((a, b) => a.date.localeCompare(b.date) || String(a.planned_start).localeCompare(String(b.planned_start)));
  }

  function materializeProjectedRun(projId) {
    const parts = String(projId || '').split('__');
    if (parts.length !== 3 || parts[0] !== 'PROJ') return null;
    const [, ttId, dateStr] = parts;
    const existing = S().peek('dailyTransportRuns').find(r => r.timetable_id === ttId && r.date === dateStr);
    if (existing) return S().getById('dailyTransportRuns', existing.id);
    const tt = S().peek('timetables').find(t => t.id === ttId);
    return tt ? createRunRecordForTimetableDate(tt, dateStr) : null;
  }

  // Window of a run in minutes from midnight of its date (end may pass 1440 for overnight runs).
  function getRunWindow(run) {
    const s = V().timeToMinutes(run.planned_start);
    let e = V().timeToMinutes(run.planned_end);
    if (s === null || e === null) return null;
    if (e < s) e += 1440;
    return { start: s, end: e };
  }

  function getRunVehicleCheck(run) {
    if (!run.vehicle_id) return { ok: false, reasons: ['No vehicle'] };
    const elig = S().getVehicleEligibility(run.vehicle_id, run.date);
    return { ok: elig.eligible, reasons: elig.reasons };
  }

  // Plain-language driver status of a run.
  function getRunAssignmentStatus(run) {
    if (!run) return 'Needs driver';
    if (['Completed', 'Cancelled'].includes(run.status)) return run.driver_id ? 'Assigned' : '—';
    if (!run.driver_id) return 'Needs driver';
    if (!['On Trip'].includes(run.status)) {
      const veh = S().peek('vehicles').find(v => v.id === run.vehicle_id);
      const elig = S().getDriverEligibility(run.driver_id, veh ? veh.licence_category : null, run.date);
      if (!elig.eligible) return 'Driver unavailable';
    }
    if (run.overrides && run.overrides.driver) return 'Changed for this day';
    if (run.driver_source === 'Cover') return 'Cover driver';
    return 'Assigned';
  }

  function runNeedsAttention(run) {
    if (['Completed', 'Cancelled', 'On Trip'].includes(run.status)) return false;
    const st = getRunAssignmentStatus(run);
    return st === 'Needs driver' || st === 'Driver unavailable' || !getRunVehicleCheck(run).ok;
  }

  function getUnassignedDailyRunWarningCount() {
    const ref = S().getRefDate();
    const span = S().peekSettings().planning_days || 7;
    return getRunsBetween(ref, V().addDaysToDate(ref, span)).filter(runNeedsAttention).length;
  }

  function resetRunToPlan(runId) {
    const run = S().getById('dailyTransportRuns', runId);
    if (!run) return null;
    S().update('dailyTransportRuns', runId, { overrides: { driver: false, vehicle: false, times: false, passengers: false } });
    syncRun(S().getById('dailyTransportRuns', runId));
    return S().getById('dailyTransportRuns', runId);
  }

  global.DailyTransportEngine = {
    getIsoWeekday, ttDays, ttStops, expandTimetablePassengers, getEmployeeAbsence, membershipActive, getActiveTimetablesForDate,
    assignmentAppliesOn, resolveDriver, resolveVehicle, buildPlan, createRunRecordForTimetableDate, syncRun, syncFutureRuns,
    regenerateRunsForDate, getProjectedUpcomingOccurrences, getProjectedBetween, getRunsBetween, materializeProjectedRun,
    getRunWindow, getRunVehicleCheck, getRunAssignmentStatus, runNeedsAttention, getUnassignedDailyRunWarningCount, resetRunToPlan,
    findPublishedDriverForTimetableDate: (ttId, d) => {
      const tt = S().peek('timetables').find(t => t.id === ttId);
      return tt ? resolveDriver(tt, d, resolveVehicle(tt, d).vehicle_id).driver_id : null;
    }
  };
})(window);
