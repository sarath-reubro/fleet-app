(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const E = () => global.DailyTransportEngine;
  const esc = (v) => global.UI.esc(v);

  let site = 'All';
  let showAll = false;
  let onlyUrgent = false;

  function touchesSite(locIds) { return site === 'All' || locIds.includes(site); }

  global.Router.register('/dashboard', ({ container }) => {
    function render() {
      const ref = S().getRefDate();
      const now = S().getNowMinutes();
      const sites = S().getSites();
      const vehicles = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).filter(v => site === 'All' || v.base_site_id === site);
      const drivers = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active').filter(d => site === 'All' || d.base_site_id === site);
      const vSt = vehicles.map(v => ({ v, st: O().getVehicleStatusAt(v.id) }));
      const dSt = drivers.map(d => ({ d, st: O().getDriverStatusAt(d.id) }));
      const count = (arr, codes) => arr.filter(x => codes.includes(x.st.code)).length;

      const runsToday = E().getRunsBetween(ref, ref).filter(r => r.status !== 'Cancelled').filter(r => {
        const locs = S().peek('dailyTransportRunStops').filter(s => s.run_id === r.id).map(s => s.location_id);
        return touchesSite(locs.length ? locs : E().ttStops(r.timetable_id).map(s => s.location_id));
      });
      const tripsToday = S().peek('jobs').filter(j => j.date === ref && j.status !== 'Cancelled').filter(j => touchesSite([j.start_location_id, j.end_location_id]));
      const runsDone = runsToday.filter(r => r.status === 'Completed').length;
      const nextRun = runsToday.filter(r => ['Assigned', 'Unassigned'].includes(r.status)).sort((a, b) => a.planned_start.localeCompare(b.planned_start))[0];
      const tripsDone = tripsToday.filter(j => j.status === 'Completed').length;
      const tripsLive = tripsToday.filter(j => j.status === 'On Trip').length;

      let items = O().getAttentionItems();
      if (onlyUrgent) items = items.filter(i => i.severity === 'critical');
      const counts = O().getAttentionCounts();
      const visible = showAll ? items : items.slice(0, 10);

      const duties = O().getDutiesForDate(ref).filter(d => d.start < 1440 && d.end > 0);
      const live = duties.filter(d => d.status === 'On Trip');
      const next = duties.filter(d => ['Assigned', 'Unassigned', 'Pending Assignment'].includes(d.status) && d.start >= now - 15 && d.start <= now + 240).slice(0, 6);

      // Trips by category today
      const byCat = {};
      tripsToday.forEach(j => { const n = S().getTripTypeName(j.trip_type_id); byCat[n] = (byCat[n] || 0) + 1; });
      if (runsToday.length) byCat['Staff runs (timetables)'] = runsToday.length;
      const maxCat = Math.max(1, ...Object.values(byCat));

      const openReq = S().peek('vehicleRequests').filter(r => r.status === 'Pending' || r.status === 'Change requested');
      const priOf = (p) => (p === 'Normal' || !p ? 'Fixed' : p);
      const priCount = (name) => openReq.filter(r => priOf(r.priority) === name).length;
      const priHash = (name) => `#/vehicle-requests?status=open&priority=${name}`;
      const changes = S().peek('tripChangeRequests').filter(c => c.status === 'Waiting');
      const toArrange = S().peek('outsideBookings').filter(b => b.status === 'To arrange');
      const inCustody = S().peek('vehicleCustodyLogs').filter(c => !c.to);
      const changeHash = changes.length === 1 && changes[0].job_id ? `#/trip-sheets/detail/${changes[0].job_id}` : '#/trip-sheets';
      const arrangeHash = toArrange.length === 1 ? `#/outside-vehicles/detail/${toArrange[0].id}` : '#/outside-vehicles';

      // Utilisation, last 7 days (hours used per day on average)
      const win = S().peekSettings().working_window || { start: '05:00', end: '22:00' };
      const winHrs = (V().timeToMinutes(win.end) - V().timeToMinutes(win.start)) / 60;
      const from7 = V().addDaysToDate(ref, -6);
      const util = vehicles.map(v => {
        let mins = 0;
        V().eachDate(from7, ref).forEach(d => {
          O().getVehicleDuties(v.id, d).filter(x => x.status === 'Completed' || x.status === 'On Trip').forEach(x => {
            const s = x.actual_start ? V().timeToMinutes(x.actual_start) : x.start;
            let e = x.actual_end ? V().timeToMinutes(x.actual_end) : (d === ref ? Math.min(now, x.end) : x.end);
            if (e < s) e += 1440;
            mins += Math.max(0, e - s);
          });
        });
        const hrs = mins / 60 / 7;
        return { v, hrs, pct: Math.min(100, (hrs / winHrs) * 100) };
      });

      const tile = (label, value, sub, icon, color, hash) => `
        <div class="col-6 col-xl">
          <a href="${hash}" class="text-decoration-none text-reset">
            <div class="kpi-tile h-100">
              <div class="d-flex justify-content-between align-items-start">
                <div><div class="kpi-label mb-1">${esc(label)}</div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div>
                <div class="kpi-icon ${color}"><i class="bi ${icon}"></i></div>
              </div>
            </div>
          </a>
        </div>`;

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `Today · ${V().formatDayLong(ref)}`,
          subtitle: `Status at ${S().getNowTime()}. Items that need you are listed first.`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Dashboard' }],
          actionsHtml: `
            <select id="dashSite" class="form-select form-select-sm" style="width:auto" aria-label="Site">
              <option value="All">All sites</option>${sites.map(s => `<option value="${s.id}" ${site === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
            </select>
            <a href="#/leave/add?type=Emergency&from=${ref}&to=${ref}" class="btn btn-outline-danger btn-sm"><i class="bi bi-person-x me-1"></i>Report driver absence</a>
            <a href="#/daily-transport/chart" class="btn btn-outline-primary btn-sm"><i class="bi bi-table me-1"></i>Today's chart</a>`
        })}

        <div class="row g-3 mb-3">
          ${tile('Vehicles free now', `${count(vSt, ['free'])}<span class="fs-6 text-muted"> / ${vehicles.length}</span>`, `${count(vSt, ['on_trip', 'booked'])} in use · ${count(vSt, ['workshop', 'not_motorable', 'blocked'])} off the road`, 'bi-truck-front', 'text-primary', '#/fleet-board/vehicles')}
          ${tile('Drivers free now', `${count(dSt, ['free', 'on_call'])}<span class="fs-6 text-muted"> / ${drivers.length}</span>`, `${count(dSt, ['driving'])} driving · ${count(dSt, ['production'])} in production · ${count(dSt, ['leave', 'weekly_off', 'off_duty', 'unavailable'])} off duty or on leave`, 'bi-person-badge', 'text-success', '#/fleet-board/drivers')}
          ${tile('Staff runs today', `${runsDone}<span class="fs-6 text-muted"> / ${runsToday.length} done</span>`, nextRun ? `Next: ${esc(nextRun.name.split(' – ')[0])} at ${nextRun.planned_start}` : 'No more runs today', 'bi-bus-front', 'text-info', '#/daily-transport/chart')}
          ${tile('Trips today', `${tripsToday.length}`, `${tripsDone} done · ${tripsLive} on the road · ${tripsToday.length - tripsDone - tripsLive} to come`, 'bi-file-earmark-text', 'text-secondary', '#/trip-sheets')}
          ${tile('Needs attention', `${counts.total}`, `${counts.critical} urgent`, 'bi-exclamation-triangle', counts.critical ? 'text-danger' : 'text-warning', '#/dashboard')}
        </div>

        <div class="mb-1 small fw-bold text-uppercase text-muted">Open work</div>
        <div class="row g-3 mb-3">
          ${tile('Emergency', priCount('Emergency'), 'Open requests', 'bi-exclamation-octagon', priCount('Emergency') ? 'text-danger' : 'text-secondary', priHash('Emergency'))}
          ${tile('Fixed time', priCount('Fixed'), 'Open requests', 'bi-clock', 'text-info', priHash('Fixed'))}
          ${tile('Flexible', priCount('Flexible'), 'Open requests', 'bi-calendar-week', 'text-secondary', priHash('Flexible'))}
          ${tile('Driver changes waiting', changes.length, changes.length ? 'A change is waiting for a decision' : 'None waiting', 'bi-arrow-left-right', changes.length ? 'text-warning' : 'text-success', changeHash)}
          ${tile('Outside vehicles to arrange', toArrange.length, 'Still to book', 'bi-truck', toArrange.length ? 'text-warning' : 'text-success', arrangeHash)}
          ${tile('Vehicles in custody', inCustody.length, 'Held away from a duty', 'bi-key', 'text-primary', '#/fleet-board/vehicles')}
        </div>

        <div class="row g-3 mb-3">
          <div class="col-lg-7">
            <div class="enterprise-card h-100">
              <div class="d-flex justify-content-between align-items-center p-3 border-bottom">
                <div><div class="fw-bold">Needs attention</div><div class="small text-muted">Runs without a driver or vehicle, on-call gaps, expiring documents, service, requests and more, for the next ${S().peekSettings().planning_days || 7} days.</div></div>
                <div class="btn-group btn-group-sm" role="group">
                  <button type="button" class="btn ${onlyUrgent ? 'btn-outline-secondary' : 'btn-secondary'}" id="attnAll">All (${counts.total})</button>
                  <button type="button" class="btn ${onlyUrgent ? 'btn-danger' : 'btn-outline-danger'}" id="attnUrgent">Urgent (${counts.critical})</button>
                </div>
              </div>
              ${visible.length ? `<ul class="attn-list">${visible.map(i => `
                <li class="attn-item attn-${i.severity}">
                  <span class="attn-dot" title="${i.severity === 'critical' ? 'Urgent' : (i.severity === 'warning' ? 'Soon' : 'For information')}"></span>
                  <div><div class="attn-cat">${esc(i.category)}</div><div class="attn-title">${esc(i.title)}</div><div class="attn-detail">${esc(i.detail)}</div></div>
                  <a href="${esc(i.action.hash)}" class="btn btn-sm ${i.severity === 'critical' ? 'btn-danger' : 'btn-outline-primary'} text-nowrap">${esc(i.action.label)}</a>
                </li>`).join('')}</ul>` : `<div class="p-4 text-center text-success"><i class="bi bi-check-circle fs-3 d-block mb-1"></i>Nothing needs you right now.</div>`}
              ${items.length > 10 ? `<div class="p-2 border-top text-center"><button type="button" class="btn btn-link btn-sm" id="attnMore">${showAll ? 'Show fewer' : `Show all ${items.length}`}</button></div>` : ''}
            </div>
          </div>
          <div class="col-lg-5 d-flex flex-column gap-3">
            <div class="enterprise-card">
              <div class="p-3 border-bottom fw-bold">On the road now</div>
              ${live.length ? `<ul class="list-unstyled mb-0">${live.map(d => `
                <li class="px-3 py-2 border-top d-flex justify-content-between gap-2">
                  <div><a href="${d.kind === 'run' ? `#/daily-transport/detail/${d.id}` : `#/trip-sheets/detail/${d.id}`}" class="fw-semibold text-decoration-none">${esc(d.ref)}</a> ${esc(d.title)}
                    <div class="small text-muted">${esc(S().getDriverName(d.driver_id))} · ${esc(S().getVehicleLabel(d.vehicle_id))}</div></div>
                  <div class="text-end small text-nowrap">${global.UI.toneBadge('Driving', 'info')}<div class="text-muted">until ${V().minutesToTime(d.end)}</div></div>
                </li>`).join('')}</ul>` : '<div class="p-3 small text-muted">No vehicle is on a run or trip at the moment.</div>'}
            </div>
            <div class="enterprise-card">
              <div class="p-3 border-bottom fw-bold">Next 4 hours</div>
              ${next.length ? `<ul class="list-unstyled mb-0">${next.map(d => `
                <li class="px-3 py-2 border-top d-flex justify-content-between gap-2">
                  <div><span class="tabular fw-semibold me-1">${V().minutesToTime(d.start)}</span><a href="${d.kind === 'run' ? `#/daily-transport/detail/${d.id}` : `#/trip-sheets/detail/${d.id}`}" class="text-decoration-none">${esc(d.title)}</a>
                    <div class="small text-muted">${d.driver_id ? esc(S().getDriverName(d.driver_id)) : '<span class="text-danger">No driver</span>'} · ${esc(S().getVehicleLabel(d.vehicle_id))}</div></div>
                  <div class="small">${global.UI.statusBadge(d.status)}</div>
                </li>`).join('')}</ul>` : '<div class="p-3 small text-muted">Nothing else starts in the next 4 hours.</div>'}
            </div>
          </div>
        </div>

        <div class="row g-3">
          <div class="col-lg-6">
            <div class="enterprise-card p-3 h-100">
              <div class="fw-bold mb-2">Today by trip category</div>
              ${Object.keys(byCat).length ? Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, n]) => `
                <div class="d-flex align-items-center gap-2 mb-2 small">
                  <div style="width:190px" class="text-truncate">${esc(k)}</div>
                  <div class="flex-grow-1 bg-light rounded" style="height:12px"><div class="rounded" style="height:12px;width:${(n / maxCat) * 100}%;background:#2563eb"></div></div>
                  <div class="tabular fw-semibold" style="width:24px">${n}</div>
                </div>`).join('') : '<div class="small text-muted">No trips today.</div>'}
            </div>
          </div>
          <div class="col-lg-6">
            <div class="enterprise-card p-3 h-100">
              <div class="d-flex justify-content-between"><div class="fw-bold mb-2">Vehicle use, last 7 days</div><a href="#/reports/utilisation" class="small">Full report</a></div>
              <div class="small text-muted mb-2">Average hours on the road per day, against the ${win.start}–${win.end} working window (${winHrs} h).</div>
              ${util.map(u => `
                <div class="d-flex align-items-center gap-2 mb-2 small">
                  <div style="width:190px" class="text-truncate">${esc(u.v.make + ' ' + u.v.model)}</div>
                  <div class="flex-grow-1 bg-light rounded" style="height:12px"><div class="rounded" style="height:12px;width:${u.pct}%;background:${u.pct < 15 ? '#f59e0b' : '#16a34a'}"></div></div>
                  <div class="tabular fw-semibold text-end" style="width:70px">${u.hrs.toFixed(1)} h · ${Math.round(u.pct)}%</div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;

      container.querySelector('#dashSite').addEventListener('change', e => { site = e.target.value; render(); });
      container.querySelector('#attnAll').addEventListener('click', () => { onlyUrgent = false; render(); });
      container.querySelector('#attnUrgent').addEventListener('click', () => { onlyUrgent = true; render(); });
      container.querySelector('#attnMore')?.addEventListener('click', () => { showAll = !showAll; render(); });
    }
    render();
  });
})(window);
