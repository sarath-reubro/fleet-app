(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const E = () => global.DailyTransportEngine;
  const esc = (v) => global.UI.esc(v);

  function tabs(active) {
    return `<ul class="nav nav-pills mb-3 gap-1">
      ${[['vehicles', 'Vehicles', 'bi-truck-front'], ['drivers', 'Drivers', 'bi-person-badge'], ['progress', 'Trip progress', 'bi-signpost-split'], ['calendar', 'Dispatch calendar', 'bi-calendar3-range']].map(([k, l, i]) => `<li class="nav-item"><a class="nav-link ${active === k ? 'active' : ''}" href="#/fleet-board/${k}"><i class="bi ${i} me-1"></i>${l}</a></li>`).join('')}
    </ul>`;
  }

  function dutyLink(d) {
    return d.kind === 'run' ? `#/daily-transport/detail/${d.id}` : `#/trip-sheets/detail/${d.id}`;
  }

  // ---------------- Vehicles ----------------
  global.Router.register('/fleet-board/vehicles', ({ container }) => {
    function render() {
      const ref = S().getRefDate();
      const list = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).map(v => ({ v, st: O().getVehicleStatusAt(v.id) }));
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Fleet board', subtitle: `Every vehicle and driver at ${S().getNowTime()} on ${V().formatDayShort(ref)}: busy, free, and until when.`, breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Fleet board' }] })}
        ${tabs('vehicles')}
        <div class="row g-3">
          ${list.map(({ v, st }) => {
            const duty = st.duty;
            const next = st.next;
            const off = ['workshop', 'not_motorable', 'blocked'].includes(st.code);
            return `<div class="col-md-6 col-xl-4"><div class="status-card status-stripe-${st.tone}">
              <div class="status-head">
                <div class="d-flex gap-2 align-items-center">${v.photo ? `<img src="${v.photo}" alt="" class="veh-thumb">` : ''}<div><a href="#/vehicles/detail/${v.id}" class="fw-bold text-decoration-none">${esc(v.make)} ${esc(v.model)}</a><div class="small text-muted">${esc(v.registration_number)} · ${v.vehicle_class === 'Goods' ? `${(v.load_capacity_kg || 0).toLocaleString()} kg` : `${v.passenger_capacity} seats`} · ${esc(v.licence_category)}</div></div></div>
                ${global.UI.liveStatus(st)}
              </div>
              <div class="small">${duty ? `<a href="${dutyLink(duty)}">${esc(duty.ref)}</a> ${esc(duty.title)} · ${esc(S().getDriverName(duty.driver_id))}` : esc(st.detail || '')}</div>
              ${next && duty ? `<div class="small text-muted">Next: ${esc(next.title)} at ${V().minutesToTime(next.start)}</div>` : ''}
              <div class="mt-auto d-flex gap-2">
                ${off ? `<a href="#/vehicles/replace/${v.id}" class="btn btn-sm btn-outline-danger">Plan replacement</a>` : `<a href="#/trip-sheets/add?vehicle=${v.id}" class="btn btn-sm btn-outline-primary">Create trip</a>`}
                <a href="#/fleet-board/calendar" class="btn btn-sm btn-outline-secondary">Day view</a>
              </div>
            </div></div>`;
          }).join('')}
        </div>`;
    }
    render();
  });

  // ---------------- Drivers ----------------
  global.Router.register('/fleet-board/drivers', ({ container }) => {
    function render() {
      const ref = S().getRefDate();
      const list = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active').map(d => ({ d, st: O().getDriverStatusAt(d.id), day: O().getDriverDaySummary(d.id, ref) }));
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Fleet board', subtitle: `Every vehicle and driver at ${S().getNowTime()} on ${V().formatDayShort(ref)}: busy, free, and until when.`, breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Fleet board' }] })}
        ${tabs('drivers')}
        <div class="row g-3">
          ${list.map(({ d, st, day }) => {
            const part = S().isPartTime(d);
            return `<div class="col-md-6 col-xl-4"><div class="status-card status-stripe-${st.tone}">
              <div class="status-head">
                <div><a href="#/drivers/detail/${d.id}" class="fw-bold text-decoration-none">${esc(d.full_name)}</a><div class="small text-muted">${esc(d.driver_type)} · ${esc((d.licence_categories || []).join(', '))} · duty ${esc(d.duty_start)}–${esc(d.duty_end)}</div></div>
                ${global.UI.liveStatus(st)}
              </div>
              <div class="small">${st.duty ? `<a href="${dutyLink(st.duty)}">${esc(st.duty.ref)}</a> ${esc(st.duty.title)} · ${esc(S().getVehicleLabel(st.duty.vehicle_id))}` : esc(st.detail || '')}</div>
              ${st.duty && st.next ? `<div class="small text-muted">Next: ${esc(st.next.title)} at ${V().minutesToTime(st.next.start)}</div>` : ''}
              <div class="small text-muted">Today so far: ${V().formatHours(day.driving)} driving${part ? ` · ${V().formatHours(day.production)} production` : ''}</div>
              <div class="mt-auto d-flex flex-wrap gap-2">
                <a href="#/drivers/trip-sheet/${d.id}?date=${ref}" class="btn btn-sm btn-outline-secondary">Trip sheet</a>
                ${['free', 'on_call'].includes(st.code) ? `<a href="#/trip-sheets/add?driver=${d.id}" class="btn btn-sm btn-outline-primary">Create trip</a>` : ''}
                ${st.code === 'production' ? `<button type="button" class="btn btn-sm btn-outline-primary release-btn" data-id="${d.id}">Release for a trip</button>` : ''}
                ${!['leave', 'weekly_off'].includes(st.code) ? `<a href="#/leave/add?driver=${d.id}&type=Emergency&from=${ref}&to=${ref}" class="btn btn-sm btn-outline-danger">Report absence</a>` : ''}
              </div>
            </div></div>`;
          }).join('')}
        </div>`;
      container.querySelectorAll('.release-btn').forEach(b => b.addEventListener('click', () => {
        const id = b.getAttribute('data-id');
        global.UI.confirmDialog({
          title: `Release ${S().getDriverName(id)} from production?`,
          message: 'He is working in production now. Create a trip for him; the system records the release and tells the production manager.',
          confirmLabel: 'Create trip for him', onConfirm: () => global.Router.navigate(`/trip-sheets/add?driver=${id}`)
        });
      }));
    }
    render();
  });

  // ---------------- Trip progress ----------------
  global.Router.register('/fleet-board/progress', ({ container }) => {
    let date = S().getRefDate();
    function render() {
      const duties = O().getDutiesForDate(date).filter(d => d.date === date && d.status !== 'Cancelled');
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Fleet board', subtitle: 'Progress of every run and trip from the drivers\' taps. No GPS: a stop shows as reached when the driver taps Reached.', breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Fleet board' }], actionsHtml: `<input type="date" id="pgDate" class="form-control form-control-sm" value="${esc(date)}">` })}
        ${tabs('progress')}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Time</th><th>Run / trip</th><th>Vehicle &amp; driver</th><th>Progress (planned → reached)</th><th>Delay</th><th>Status</th></tr></thead>
          <tbody>${duties.length ? duties.map(d => {
            let prog = '';
            let delay = 0;
            if (d.kind === 'run') {
              const stops = d.is_projected ? [] : S().peek('dailyTransportRunStops').filter(s => s.run_id === d.id).sort((a, b) => a.sequence - b.sequence);
              const shown = stops.length > 6 ? [stops[0], ...stops.filter(s => s.status === 'Reached').slice(-2), ...stops.filter(s => s.status !== 'Reached').slice(0, 2), stops[stops.length - 1]].filter((s, i, arr) => arr.indexOf(s) === i).sort((a, b) => a.sequence - b.sequence) : stops;
              prog = shown.map(s => `<span class="${s.status === 'Reached' ? 'text-success' : 'text-muted'}">${esc(S().getLocationName(s.location_id))} ${esc(s.actual_time || s.planned_time)}${s.status === 'Reached' ? ' ✓' : ''}</span>`).join(' → ');
              if (stops.length > shown.length) prog += ` <span class="small text-muted">(${stops.filter(s => s.status === 'Reached').length}/${stops.length} stops)</span>`;
              const last = stops.filter(s => s.actual_time).slice(-1)[0];
              if (last) delay = V().timeToMinutes(last.actual_time) - V().timeToMinutes(last.planned_time);
            } else {
              const j = d.job;
              const pts = [...S().peek('jobPickupPoints').filter(p => p.job_id === j.id), ...S().peek('jobTasks').filter(t => t.job_id === j.id)].sort((a, b) => a.sequence - b.sequence);
              prog = `<span>${esc(S().getLocationName(j.start_location_id))}${j.actual_start ? ' ' + esc(j.actual_start.slice(11, 16)) + ' ✓' : ''}</span>` + pts.map(p => ` → <span class="${p.reached_at ? 'text-success' : 'text-muted'}">${esc(S().getLocationName(p.location_id))} ${esc(p.reached_at || p.planned_time || '')}${p.reached_at ? ' ✓' : ''}</span>`).join('') + (pts.length ? '' : ` → <span class="${j.actual_end ? 'text-success' : 'text-muted'}">${esc(S().getLocationName(j.end_location_id))}</span>`);
              const dl = S().peek('jobDelays').filter(x => x.job_id === j.id);
              delay = dl.reduce((a, x) => a + (x.estimated_minutes || 0), 0);
            }
            return `<tr><td class="tabular">${V().minutesToTime(d.start)}–${V().minutesToTime(d.end)}</td><td><a href="${dutyLink(d)}" class="fw-semibold text-decoration-none">${esc(d.ref)}</a><div class="small text-muted">${esc(d.title)}</div></td><td class="small">${esc(S().getVehicleLabel(d.vehicle_id))}<div>${d.driver_id ? esc(S().getDriverName(d.driver_id)) : '<span class="text-danger">No driver</span>'}</div></td><td class="small">${prog || '<span class="text-muted">Not started</span>'}</td><td class="${delay > 5 ? 'text-warning-emphasis fw-semibold' : ''}">${delay > 0 ? delay + ' min' : '—'}</td><td>${global.UI.statusBadge(d.status === 'Unassigned' ? 'Needs driver' : d.status)}</td></tr>`;
          }).join('') : `<tr><td colspan="6">${global.UI.emptyState('Nothing on this day.')}</td></tr>`}</tbody>
        </table></div></div>`;
      container.querySelector('#pgDate').addEventListener('change', e => { date = e.target.value || date; render(); });
    }
    render();
  });

  // ---------------- Dispatch calendar ----------------
  const DAY_START = 4 * 60;
  const DAY_END = 24 * 60;
  const pct = (m) => ((Math.max(DAY_START, Math.min(DAY_END, m)) - DAY_START) / (DAY_END - DAY_START)) * 100;

  global.Router.register('/fleet-board/calendar', ({ container, query }) => {
    let date = (query && query.get('date')) || S().getRefDate();
    function render() {
      const ref = S().getRefDate();
      const duties = O().getDutiesForDate(date).filter(d => d.status !== 'Cancelled');
      const vehicles = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status));
      const drivers = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active');
      const nowM = date === ref ? S().getNowMinutes() : null;
      const onCall = S().peek('emergencyOnCallRosters').filter(o => o.status === 'Active' && (o.date === date || o.date === V().addDaysToDate(date, -1)));

      const bar = (d) => {
        const left = pct(d.start);
        const width = Math.max(0.8, pct(d.end) - left);
        if (d.end <= DAY_START || d.start >= DAY_END) return '';
        const cls = d.kind === 'run' ? 'run' : (d.priority === 'Emergency' ? 'emergency' : 'trip');
        const needs = !d.driver_id;
        const done = d.status === 'Completed' ? 'done' : '';
        const tip = `${d.ref} ${d.title} ${V().minutesToTime(d.start)}–${V().minutesToTime(d.end)} · ${S().getDriverName(d.driver_id)} · ${S().getVehicleLabel(d.vehicle_id)} · ${d.status}`;
        return `<a href="${dutyLink(d)}" class="cal-bar ${cls} ${done} ${needs ? 'needs' : ''}" style="left:${left}%;width:${width}%" title="${esc(tip)}">${esc(V().minutesToTime(d.start))} ${esc(d.title)}<br><span class="opacity-75">${needs ? 'No driver' : esc(S().getDriverName(d.driver_id))}</span></a>`;
      };
      const band = (cls, s, e, title) => (e <= DAY_START || s >= DAY_END) ? '' : `<div class="cal-band ${cls}" style="left:${pct(s)}%;width:${pct(e) - pct(s)}%" title="${esc(title)}"></div>`;
      const ocBands = (filter) => onCall.filter(filter).map(o => {
        const w = O().shiftWindow(o.shift);
        const shift = o.date === date ? 0 : -1440;
        return band('oncall', w.start + shift, w.end + shift, `${o.shift} on-call: ${S().getDriverName(o.driver_id)} with ${S().getVehicleLabel(o.vehicle_id)}`);
      }).join('');
      const hours = [];
      for (let h = 4; h <= 22; h += 2) hours.push(`<span class="cal-hour" style="left:${pct(h * 60)}%">${String(h % 24).padStart(2, '0')}:00</span>`);

      const row = (label, sub, inner, attrs) => `<div class="cal-row"><div class="cal-label"><div class="fw-semibold">${label}</div><div class="small text-muted">${sub}</div></div><div class="cal-track" ${attrs}>${inner}${nowM !== null ? `<div class="cal-now" style="left:${pct(nowM)}%"></div>` : ''}</div></div>`;

      const vehRows = vehicles.map(v => {
        const st = O().getVehicleStatusAt(v.id, date, date === ref ? S().getNowTime() : '06:00');
        let inner = '';
        if (['workshop', 'not_motorable', 'blocked'].includes(st.code)) inner += band('workshop', DAY_START, DAY_END, `${st.label}: ${st.detail || ''}`);
        inner += ocBands(o => o.vehicle_id === v.id);
        inner += duties.filter(d => d.vehicle_id === v.id).map(bar).join('');
        return row(`${esc(v.make)} ${esc(v.model)}`, `${esc(v.registration_number)} · ${v.vehicle_class === 'Goods' ? (v.load_capacity_kg || 0) + ' kg' : v.passenger_capacity + ' seats'}${['workshop', 'not_motorable', 'blocked'].includes(st.code) ? ` · <span class="text-danger">${esc(st.label)}</span>` : ''}`, inner, `data-vehicle="${v.id}"`);
      }).join('');

      const drvRows = drivers.map(d => {
        let inner = '';
        const leave = S().hasDriverLeaveOnDate(d.id, date);
        const wo = S().isDriverWeeklyOff(d.id, date);
        if (leave || wo) inner += band('off', DAY_START, DAY_END, leave ? `${leave.leave_type} leave` : 'Weekly off');
        else {
          const w = O().getDutyWindow(d);
          if (w) inner += band(S().isPartTime(d) ? 'production' : 'duty', w.start, w.end, S().isPartTime(d) ? `Duty ${d.duty_start}–${d.duty_end}: in production when not driving` : `Duty hours ${d.duty_start}–${d.duty_end}`);
        }
        inner += ocBands(o => o.driver_id === d.id);
        inner += duties.filter(x => x.driver_id === d.id).map(bar).join('');
        return row(esc(d.full_name), `${esc(d.driver_type)}${leave ? ' · <span class="text-warning-emphasis">On leave</span>' : (wo ? ' · Weekly off' : '')}`, inner, `data-driver="${d.id}"`);
      }).join('');

      const unassigned = duties.filter(d => !d.driver_id && d.start < DAY_END);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Dispatch calendar',
          subtitle: 'Busy and free time of every vehicle and driver. Click a bar to open it; click an empty space to create a trip at that time.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Dispatch calendar' }],
          actionsHtml: `<div class="input-group input-group-sm" style="width:auto"><button class="btn btn-outline-secondary" id="calPrev" aria-label="Previous day"><i class="bi bi-chevron-left"></i></button><input type="date" id="calDate" class="form-control" value="${esc(date)}"><button class="btn btn-outline-secondary" id="calNext" aria-label="Next day"><i class="bi bi-chevron-right"></i></button></div><button class="btn btn-outline-secondary btn-sm" id="calToday">Today</button>`
        })}
        ${tabs('calendar')}
        <div class="cal-legend mb-2 small">
          <span><i style="background:#dbeafe"></i>Staff run</span><span><i style="background:#ccfbf1"></i>Trip</span><span><i style="background:#fee2e2"></i>Emergency</span>
          <span><i style="background:#fef3c7;border-style:dashed"></i>No driver</span><span><i style="background:repeating-linear-gradient(45deg,rgba(245,158,11,.3) 0 4px,transparent 4px 8px)"></i>On call</span>
          <span><i style="background:rgba(147,51,234,.15)"></i>Part-time: in production</span><span><i style="background:rgba(22,163,74,.12)"></i>Duty hours</span><span><i style="background:repeating-linear-gradient(45deg,rgba(100,116,139,.3) 0 4px,transparent 4px 8px)"></i>Leave / off</span>
          ${nowM !== null ? '<span><i style="background:#dc2626;width:3px"></i>Now</span>' : ''}
        </div>
        ${unassigned.length ? `<div class="alert alert-warning py-2 small">${unassigned.length} run(s) or trip(s) on this day have no driver: ${unassigned.map(d => `<a href="${dutyLink(d)}">${esc(d.title)} ${V().minutesToTime(d.start)}</a>`).join(', ')}.</div>` : ''}
        <div class="enterprise-card cal-wrap">
          <div class="cal-grid">
            <div class="cal-row cal-head"><div class="cal-label fw-semibold">${V().formatDayShort(date)}</div><div class="cal-track">${hours.join('')}</div></div>
            <div class="cal-row"><div class="cal-label small fw-bold text-uppercase text-muted" style="background:#f8fafc">Vehicles</div><div class="cal-track" style="height:26px;background:#f8fafc"></div></div>
            ${vehRows}
            <div class="cal-row"><div class="cal-label small fw-bold text-uppercase text-muted" style="background:#f8fafc">Drivers</div><div class="cal-track" style="height:26px;background:#f8fafc"></div></div>
            ${drvRows}
          </div>
        </div>`;

      const go = (d) => { date = d; global.Router.navigate(`/fleet-board/calendar?date=${d}`); };
      container.querySelector('#calPrev').addEventListener('click', () => go(V().addDaysToDate(date, -1)));
      container.querySelector('#calNext').addEventListener('click', () => go(V().addDaysToDate(date, 1)));
      container.querySelector('#calToday').addEventListener('click', () => go(ref));
      container.querySelector('#calDate').addEventListener('change', e => { if (e.target.value) go(e.target.value); });
      container.querySelectorAll('.cal-track[data-vehicle], .cal-track[data-driver]').forEach(track => {
        track.style.cursor = 'copy';
        track.addEventListener('click', e => {
          if (e.target.closest('.cal-bar')) return;
          const rect = track.getBoundingClientRect();
          const m = DAY_START + Math.round(((e.clientX - rect.left) / rect.width) * (DAY_END - DAY_START) / 15) * 15;
          const t = V().minutesToTime(Math.min(m, 23 * 60 + 45));
          const v = track.getAttribute('data-vehicle');
          const d = track.getAttribute('data-driver');
          global.Router.navigate(`/trip-sheets/add?date=${date}&start=${t}${v ? `&vehicle=${v}` : ''}${d ? `&driver=${d}` : ''}`);
        });
      });
    }
    render();
  });
})(window);
