(function (global) {
  'use strict';

  // Cover planner (driver on leave) and replacement planner (vehicle out of service).
  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const esc = (v) => global.UI.esc(v);
  const H = () => global.LeaveHelpers;

  function timeRange(r) { return r.start === null ? '—' : `${V().minutesToTime(r.start)}–${V().minutesToTime(r.end)}`; }

  // ---------------- Driver cover ----------------
  global.Router.register('/leave/cover/:id', ({ container, params }) => {
    const choices = {};

    function render() {
      const l = S().getById('driverLeaves', params.id);
      if (!l) { global.UI.toast('Leave not found.', 'danger'); global.Router.navigate('/leave'); return; }
      const today = S().getRefDate();
      const absent = S().getDriverWithUser(l.driver_id);
      const from = l.from_date < today ? today : l.from_date;
      const rows = l.status === 'Active' ? O().getDriverAffectedDuties(l.driver_id, from, l.to_date) : [];
      rows.forEach(r => {
        r.licence = H().licenceFor(r);
        r.sugg = r.locked ? [] : O().suggestDrivers({ date: r.date, start: r.start, end: r.kind === 'oncall' ? r.start : r.end, licence: r.licence, vehicleId: r.vehicle_id, excludeIds: [r.id], emergency: r.kind === 'oncall' }).filter(s => s.driver.id !== l.driver_id);
        if (choices[r.key] === undefined) {
          const best = r.sugg.find(s => s.ok);
          choices[r.key] = r.covered_by || (best ? best.driver.id : '');
        }
      });
      const open = rows.filter(r => !r.locked && !r.covered_by);
      const covered = rows.filter(r => r.covered_by);
      const locked = rows.filter(r => r.locked);
      // Drivers who can take every open duty
      const allOk = open.length ? S().getAllDriversWithUsers().filter(d => d.id !== l.driver_id && open.every(r => (r.sugg.find(s => s.driver.id === d.id) || {}).ok)) : [];

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `Cover for ${absent ? absent.full_name : ''}`,
          subtitle: `${l.leave_type} leave · ${V().formatDayLong(l.from_date)}${l.to_date !== l.from_date ? ' to ' + V().formatDayLong(l.to_date) : ''}`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Leave & cover', hash: '#/leave' }, { label: 'Plan cover' }],
          actionsHtml: `<a href="#/leave/detail/${l.id}" class="btn btn-outline-secondary btn-sm">Leave details</a>`
        })}
        ${l.status !== 'Active' ? `<div class="alert alert-secondary">This leave is ${esc(l.status.toLowerCase())}. Nothing to cover.</div>` : ''}
        <div class="row g-3 mb-3">
          <div class="col-6 col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Duties in the leave</div><div class="fs-4 fw-bold">${rows.length}</div></div></div>
          <div class="col-6 col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Need cover</div><div class="fs-4 fw-bold ${open.length ? 'text-danger' : 'text-success'}">${open.length}</div></div></div>
          <div class="col-6 col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Covered</div><div class="fs-4 fw-bold text-success">${covered.length}</div></div></div>
          <div class="col-6 col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">In progress (stay with the driver)</div><div class="fs-4 fw-bold">${locked.length}</div></div></div>
        </div>

        ${open.length ? `
          <div class="enterprise-card p-3 mb-3 d-flex flex-wrap align-items-end gap-2">
            <div>
              <label class="form-label small fw-semibold mb-1" for="coverAll">One driver for every open duty</label>
              <select id="coverAll" class="form-select form-select-sm" style="min-width:280px">
                <option value="">${allOk.length ? 'Choose a driver…' : 'Nobody can take all of them'}</option>
                ${allOk.map(d => `<option value="${d.id}">${esc(d.full_name)} (${esc(d.driver_type)})</option>`).join('')}
              </select>
            </div>
            <button type="button" id="coverAllBtn" class="btn btn-outline-primary btn-sm" ${allOk.length ? '' : 'disabled'}>Use for all</button>
            <div class="small text-muted ms-md-3">Suggestions put the right licence, free time and permanent drivers first. Part-time drivers are suggested last because they work in production.</div>
          </div>` : ''}

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise align-middle mb-0">
              <thead><tr><th>Date</th><th>Time</th><th>Duty</th><th>Vehicle</th><th style="min-width:300px">Cover</th></tr></thead>
              <tbody>
                ${rows.length ? rows.map(r => {
                  if (r.locked) return `<tr class="cover-row-locked"><td class="tabular">${V().formatDayShort(r.date)}</td><td class="tabular">${timeRange(r)}</td><td>${H().kindBadge(r.kind)} ${esc(r.title)}<div class="small">${esc(r.ref)}</div></td><td>${esc(S().getVehicleLabel(r.vehicle_id))}</td><td>In progress: stays with ${esc(absent.full_name)}. <a href="#/daily-transport/detail/${r.id}">Record a hand-over</a> if he cannot finish.</td></tr>`;
                  if (r.covered_by) return `<tr><td class="tabular">${V().formatDayShort(r.date)}</td><td class="tabular">${timeRange(r)}</td><td>${H().kindBadge(r.kind)} ${esc(r.title)}<div class="small text-muted">${esc(r.ref)}</div></td><td>${esc(S().getVehicleLabel(r.vehicle_id))}</td><td>${global.UI.toneBadge('Covered', 'success')} <strong>${esc(S().getDriverName(r.covered_by))}</strong>${r.cover_source === 'Cover' ? ' <span class="small text-muted">(cover assignment)</span>' : ''}</td></tr>`;
                  const anyOk = r.sugg.some(s => s.ok);
                  return `<tr>
                    <td class="tabular">${V().formatDayShort(r.date)}</td>
                    <td class="tabular">${timeRange(r)}</td>
                    <td>${H().kindBadge(r.kind)} ${esc(r.title)}<div class="small text-muted">${esc(r.ref)}${r.is_projected ? ' · not generated yet' : ''}</div></td>
                    <td>${esc(S().getVehicleLabel(r.vehicle_id))}${r.licence ? `<div class="small text-muted">${esc(r.licence)} licence</div>` : ''}</td>
                    <td>
                      ${anyOk ? '' : `<div class="mb-1">${global.UI.toneBadge(`No eligible cover${r.licence ? ' (needs ' + r.licence + ' licence)' : ''}`, 'danger')}</div>`}
                      <select class="form-select form-select-sm cover-sel" data-key="${esc(r.key)}">
                        <option value="">Leave open for now</option>
                        ${r.sugg.map(s => `<option value="${s.driver.id}" ${choices[r.key] === s.driver.id ? 'selected' : ''} ${s.ok ? '' : 'disabled'}>${esc(global.UI.suggestionOptionText(s.driver.full_name, s))}</option>`).join('')}
                      </select>
                      ${!anyOk && r.kind === 'run' ? `<div class="small text-muted mt-1">Options: <a href="#/daily-transport/detail/${r.is_projected ? `PROJ__${r.timetable_id}__${r.date}` : r.id}">change the vehicle for this day</a> so a light-licence driver can drive, call the on-call driver, or cancel the run and tell the employees.</div>` : ''}
                    </td>
                  </tr>`;
                }).join('') : `<tr><td colspan="5">${global.UI.emptyState('No runs, trips or on-call duties fall in this leave.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${open.length ? `
            <div class="p-3 border-top d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="small text-muted">Staff runs get a dated cover assignment, so ${esc(absent.full_name)} gets them back automatically when the leave ends or is cancelled. The cover drivers are notified on the app.</div>
              <div id="coverErr" class="text-danger small d-none"></div>
              <button type="button" id="saveCoverBtn" class="btn btn-primary"><i class="bi bi-check2-circle me-1"></i>Save cover</button>
            </div>` : ''}
        </div>`;

      container.querySelectorAll('.cover-sel').forEach(sel => sel.addEventListener('change', () => { choices[sel.getAttribute('data-key')] = sel.value; }));
      container.querySelector('#coverAllBtn')?.addEventListener('click', () => {
        const id = container.querySelector('#coverAll').value;
        if (!id) return;
        open.forEach(r => { choices[r.key] = id; });
        render();
      });
      container.querySelector('#saveCoverBtn')?.addEventListener('click', () => {
        // The same driver cannot cover two duties at the same time.
        const picked = open.filter(r => choices[r.key]);
        for (let i = 0; i < picked.length; i++) {
          for (let k = i + 1; k < picked.length; k++) {
            const a = picked[i], b = picked[k];
            if (a.kind !== 'oncall' && b.kind !== 'oncall' && choices[a.key] === choices[b.key] && a.date === b.date && a.start < b.end && b.start < a.end) {
              const err = container.querySelector('#coverErr');
              err.textContent = `${S().getDriverName(choices[a.key])} cannot cover ${a.title} and ${b.title} at the same time on ${V().formatDayShort(a.date)}.`;
              err.classList.remove('d-none');
              return;
            }
          }
        }
        const selections = open.map(r => {
          const s = r.sugg.find(x => x.driver.id === choices[r.key]);
          return { kind: r.kind, id: r.id, date: r.date, timetable_id: r.timetable_id, start: r.start, end: r.end, cover_driver_id: choices[r.key] || null, needsRelease: !!(s && s.needsRelease) };
        });
        const res = O().applyDriverCover({ driverId: l.driver_id, leaveId: l.id, reason: `Cover for ${absent.full_name} (${l.leave_type.toLowerCase()} leave)` }, selections);
        global.AppUI.refreshTopbarBadges();
        const coveredN = selections.filter(s => s.cover_driver_id).length;
        global.UI.toast(res.uncovered ? `Cover saved for ${coveredN} duty(ies). ${res.uncovered} still open; they stay in Needs attention.` : `All ${coveredN} duty(ies) covered. Drivers notified.`, res.uncovered ? 'warning' : 'success');
        Object.keys(choices).forEach(k => delete choices[k]);
        render();
      });
    }
    render();
  });

  // ---------------- Vehicle replacement ----------------
  global.Router.register('/vehicles/replace/:id', ({ container, params, query }) => {
    const v0 = S().getById('vehicles', params.id);
    if (!v0) { global.UI.toast('Vehicle not found.', 'danger'); global.Router.navigate('/vehicles'); return; }
    const today = S().getRefDate();
    const issueId = query && query.get('issue');
    const state = {
      from: (query && query.get('from')) || today,
      to: (query && query.get('to')) || (v0.maintenance_until && v0.maintenance_until >= today ? v0.maintenance_until : V().addDaysToDate(today, 2)),
      reason: issueId ? `Issue ${issueId}` : (v0.status === 'Under Maintenance' ? (v0.other_reason || 'In workshop') : 'Vehicle unavailable')
    };
    const choices = {};

    function render() {
      const v = S().getById('vehicles', params.id);
      const elig = S().getVehicleEligibility(v.id, state.from);
      const rows = O().getVehicleAffectedDuties(v.id, state.from < today ? today : state.from, state.to);
      rows.forEach(r => {
        const w = { date: r.date, start: r.start, end: r.end, vClass: r.vClass, pax: r.kind === 'oncall' ? 1 : r.pax, weightKg: r.weight || 0, driverId: r.driver_id, excludeIds: [r.id] };
        r.sugg = r.locked ? [] : O().suggestVehicles(w).filter(s => s.vehicle.id !== v.id);
        if (choices[r.key] === undefined) {
          const best = r.sugg.find(s => s.ok);
          choices[r.key] = r.covered_by || (best ? best.vehicle.id : '');
        }
      });
      const open = rows.filter(r => !r.locked && !r.covered_by);
      const reps = S().peek('vehicleReplacements').filter(x => x.original_vehicle_id === v.id && x.status === 'Active' && x.to_date >= today);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `Replace ${v.registration_number} ${v.make} ${v.model}`,
          subtitle: elig.eligible ? 'The vehicle can be used today. Plan a replacement for the dates it will be off the road.' : `Cannot be used: ${elig.reasons.join(', ')}`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicles', hash: '#/vehicles' }, { label: v.registration_number, hash: `#/vehicles/detail/${v.id}` }, { label: 'Plan replacement' }],
          actionsHtml: reps.length ? `<button type="button" id="backInServiceBtn" class="btn btn-success btn-sm"><i class="bi bi-check-circle me-1"></i>Vehicle is back in service</button>` : ''
        })}
        <div class="enterprise-card p-3 mb-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3"><label class="form-label small fw-semibold" for="rpFrom">Off the road from</label><input type="date" id="rpFrom" class="form-control form-control-sm" value="${esc(state.from)}"></div>
            <div class="col-md-3"><label class="form-label small fw-semibold" for="rpTo">Until (expected)</label><input type="date" id="rpTo" class="form-control form-control-sm" value="${esc(state.to)}"></div>
            <div class="col-md-6"><label class="form-label small fw-semibold" for="rpReason">Reason</label><input type="text" id="rpReason" class="form-control form-control-sm" value="${esc(state.reason)}"></div>
          </div>
          ${reps.length ? `<div class="small mt-2 text-muted">Replacements in place: ${reps.map(x => `${esc(S().getById('timetables', x.timetable_id)?.name || '')} → ${esc(S().getVehicleLabel(x.replacement_vehicle_id))} (${V().formatDayShort(x.from_date)}–${V().formatDayShort(x.to_date)})`).join('; ')}</div>` : ''}
        </div>
        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise align-middle mb-0">
              <thead><tr><th>Date</th><th>Time</th><th>Duty</th><th>Needs</th><th>Driver</th><th style="min-width:300px">Replacement vehicle</th></tr></thead>
              <tbody>
                ${rows.length ? rows.map(r => {
                  const needs = r.vClass === 'Goods' ? `${r.weight || 0} kg` : `${r.pax || 0} seats`;
                  const base = `<td class="tabular">${V().formatDayShort(r.date)}</td><td class="tabular">${timeRange(r)}</td><td>${H().kindBadge(r.kind)} ${esc(r.title)}<div class="small text-muted">${esc(r.ref)}</div></td><td>${needs}</td><td>${esc(S().getDriverName(r.driver_id))}</td>`;
                  if (r.locked) return `<tr class="cover-row-locked">${base}<td>In progress on this vehicle.</td></tr>`;
                  if (r.covered_by) return `<tr>${base}<td>${global.UI.toneBadge('Replaced', 'success')} <strong>${esc(S().getVehicleLabel(r.covered_by))}</strong></td></tr>`;
                  const anyOk = r.sugg.some(s => s.ok);
                  return `<tr>${base}<td>
                    ${anyOk ? '' : `<div class="mb-1">${global.UI.toneBadge('No suitable vehicle free', 'danger')}</div>`}
                    <select class="form-select form-select-sm rep-sel" data-key="${esc(r.key)}">
                      <option value="">Leave open for now</option>
                      ${r.sugg.map(s => `<option value="${s.vehicle.id}" ${choices[r.key] === s.vehicle.id ? 'selected' : ''} ${s.ok ? '' : 'disabled'}>${esc(global.UI.suggestionOptionText(`${s.vehicle.registration_number} ${s.vehicle.make} ${s.vehicle.model} (${s.vehicle.vehicle_class === 'Goods' ? (s.vehicle.load_capacity_kg || 0) + ' kg' : s.vehicle.passenger_capacity + ' seats'})`, s))}</option>`).join('')}
                    </select>
                    ${!anyOk && r.kind === 'run' ? '<div class="small text-muted mt-1">No other vehicle has enough seats at this time. Consider splitting the run or hiring a vehicle, and tell the employees.</div>' : ''}
                  </td></tr>`;
                }).join('') : `<tr><td colspan="6">${global.UI.emptyState('No runs, trips or on-call duties use this vehicle in these dates.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${open.length ? `<div class="p-3 border-top d-flex justify-content-between align-items-center gap-2 flex-wrap"><div class="small text-muted">Staff runs get a dated replacement, so they go back to ${esc(v.make)} ${esc(v.model)} automatically when it returns. Drivers are notified.</div><button type="button" id="saveRepBtn" class="btn btn-primary"><i class="bi bi-check2-circle me-1"></i>Save replacement</button></div>` : ''}
        </div>`;

      ['#rpFrom', '#rpTo'].forEach(sel => container.querySelector(sel).addEventListener('change', () => {
        state.from = container.querySelector('#rpFrom').value || today;
        state.to = container.querySelector('#rpTo').value || state.from;
        if (state.to < state.from) state.to = state.from;
        Object.keys(choices).forEach(k => delete choices[k]);
        render();
      }));
      container.querySelector('#rpReason').addEventListener('change', e => { state.reason = e.target.value; });
      container.querySelectorAll('.rep-sel').forEach(sel => sel.addEventListener('change', () => { choices[sel.getAttribute('data-key')] = sel.value; }));
      container.querySelector('#saveRepBtn')?.addEventListener('click', () => {
        const selections = open.map(r => ({ kind: r.kind, id: r.id, date: r.date, timetable_id: r.timetable_id, replacement_vehicle_id: choices[r.key] || null }));
        const res = O().applyVehicleReplacement({ vehicleId: v.id, issueId, reason: state.reason }, selections);
        selections.filter(s => s.replacement_vehicle_id).forEach(s => {
          const row = open.find(r => r.id === s.id);
          if (row && row.driver_id) O().notifyEvent('run_changed', { driver_id: row.driver_id }, 'Vehicle changed', `${row.title} on ${V().formatDayShort(row.date)}: use ${S().getVehicleFullLabel(s.replacement_vehicle_id)} instead of ${v.registration_number}.`);
        });
        global.AppUI.refreshTopbarBadges();
        global.UI.toast(res.uncovered ? `Replacement saved. ${res.uncovered} duty(ies) still need a vehicle.` : 'Replacement saved. Drivers notified.', res.uncovered ? 'warning' : 'success');
        Object.keys(choices).forEach(k => delete choices[k]);
        render();
      });
      container.querySelector('#backInServiceBtn')?.addEventListener('click', () => {
        global.UI.confirmDialog({
          title: 'Vehicle back in service',
          message: `End the replacements for ${v.registration_number} from today? Staff runs that have not started go back to this vehicle.`,
          confirmLabel: 'Back in service', confirmClass: 'btn-success',
          onConfirm: () => {
            const n = O().endVehicleReplacements(v.id);
            if (v.status === 'Under Maintenance') S().update('vehicles', v.id, { status: 'Active', maintenance_until: null, other_reason: '' });
            global.ActivityLogService.log('Vehicles', 'Update', `${v.registration_number} back in service; ${n} replacement(s) ended`, 'vehicle', v.id, []);
            global.AppUI.refreshTopbarBadges();
            global.UI.toast(`${v.registration_number} is back in service.`);
            render();
          }
        });
      });
    }
    render();
  });
})(window);
