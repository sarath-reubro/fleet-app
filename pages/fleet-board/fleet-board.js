(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const E = () => global.DailyTransportEngine;
  const esc = (v) => global.UI.esc(v);

  function tabs(active) {
    return `<ul class="nav nav-pills mb-3 gap-1">
      ${[['vehicles', 'Vehicles', 'bi-truck-front'], ['drivers', 'Drivers', 'bi-person-badge'], ['map', 'Map', 'bi-geo-alt'], ['progress', 'Trip progress', 'bi-signpost-split'], ['calendar', 'Dispatch calendar', 'bi-calendar3-range']].map(([k, l, i]) => `<li class="nav-item"><a class="nav-link ${active === k ? 'active' : ''}" href="#/fleet-board/${k}"><i class="bi ${i} me-1"></i>${l}</a></li>`).join('')}
    </ul>`;
  }

  function dutyLink(d) {
    return d.kind === 'run' ? `#/daily-transport/detail/${d.id}` : `#/trip-sheets/detail/${d.id}`;
  }

  function custodyOf(vehicleId) {
    return global.RequestService.custodyOf(vehicleId);
  }

  function custodyPhrase(v) {
    const c = custodyOf(v.id);
    if (!c) return '';
    const since = (c.from || '').slice(11, 16);
    const kind = c.kind === 'overnight' ? 'overnight' : ((c.kind === 'break' || c.break_id) ? 'break' : (c.kind || 'held'));
    return `With ${c.driver || '—'} at ${c.place || '—'} (${kind}) since ${since}`;
  }

  function awayFromBase(v) {
    const c = custodyOf(v.id);
    if (!c || !c.driver_id) return null;
    if (v.base_site_id && c.location_id === v.base_site_id) return null;
    return c;
  }

  function latestBringBack(vehicleId) {
    return S().peek('bringBackRequests').filter(b => b.vehicle_id === vehicleId).sort((a, b) => String(b.asked_at).localeCompare(String(a.asked_at)))[0] || null;
  }

  // The line stays only for the open custody this ask belongs to, and not after Done.
  function activeBringBack(v) {
    const c = custodyOf(v.id);
    if (!c) return null;
    const b = latestBringBack(v.id);
    if (!b || b.status === 'Done') return null;
    if (c.from && b.asked_at && String(b.asked_at) < String(c.from)) return null;
    return b;
  }

  function bringBackLine(b) {
    if (!b) return '';
    const asked = (b.asked_at || '').slice(11, 16);
    if (b.status === 'Asked') return `Asked at ${asked}, waiting for an answer`;
    if (b.answer === 'On my way') return `On my way (${(b.answered_at || '').slice(11, 16)})`;
    if (b.answer === "Can't now") return `Can't now: ${b.reason || '—'}`;
    return b.status || '';
  }

  function askBringBack(v, onDone) {
    const held = awayFromBase(v);
    if (!held) return;
    const { modalEl, modal } = global.UI.showModal({
      title: `Ask ${held.driver} to bring ${v.registration_number} back?`,
      bodyHtml: `<p class="small mb-2">The vehicle is at ${esc(held.place)}, away from base. The driver is asked to bring it back.</p>
        <div id="bbErr" class="text-danger small mt-2 d-none"></div>`,
      footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button type="button" id="bbYes" class="btn btn-primary">Ask to bring it back</button>`
    });
    modalEl.querySelector('#bbYes').addEventListener('click', () => {
      const res = global.RequestService.askBringBack(v.id, global.RequestService.actorAdmin());
      const err = modalEl.querySelector('#bbErr');
      if (!res.ok) {
        err.textContent = res.error || 'Could not ask.';
        err.classList.remove('d-none');
        global.UI.toast(res.error || 'Could not ask.', 'danger');
        return;
      }
      modal.hide();
      global.UI.toast(`Asked ${held.driver} to bring ${v.registration_number} back.`);
      if (onDone) onDone();
    });
  }

  // ---------------- Vehicles ----------------
  global.Router.register('/fleet-board/vehicles', ({ container }) => {
    function render() {
      const ref = S().getRefDate();
      const list = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).map(v => ({ v, st: O().getVehicleStatusAt(v.id) }));
      const outside = global.RequestService.outsideToday(ref);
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
              ${!duty && custodyPhrase(v) ? `<div class="small r7-custody"><i class="bi bi-person me-1" aria-hidden="true"></i><i class="bi bi-geo-alt me-1" aria-hidden="true"></i>${esc(custodyPhrase(v))}</div>` : ''}
              ${!duty && bringBackLine(activeBringBack(v)) ? `<div class="small r7-bring">${esc(bringBackLine(activeBringBack(v)))}</div>` : ''}
              <div class="mt-auto d-flex flex-wrap gap-2">
                ${off ? `<a href="#/vehicles/replace/${v.id}" class="btn btn-sm btn-outline-danger">Plan replacement</a>` : `<a href="#/trip-sheets/add?vehicle=${v.id}" class="btn btn-sm btn-outline-primary">Create trip</a>`}
                ${!duty && awayFromBase(v) && (!activeBringBack(v) || activeBringBack(v).status !== 'Asked') ? `<button type="button" class="btn btn-sm btn-outline-primary ask-back" data-id="${v.id}">Ask to bring it back</button>` : ''}
                <a href="#/fleet-board/calendar" class="btn btn-sm btn-outline-secondary">Day view</a>
              </div>
            </div></div>`;
          }).join('')}
        </div>
        <div class="mt-4">
          <h6 class="fw-bold mb-2">Outside vehicles today</h6>
          ${outside.length ? `<div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise mb-0">
            <thead><tr><th>Trip</th><th>Type</th><th>Route</th><th>Supplier</th><th>State</th></tr></thead>
            <tbody>${outside.map(({ job, booking }) => `<tr>
              <td><a href="#/outside-vehicles/detail/${booking ? booking.id : job.id}">${esc(job.trip_number || job.job_number)}</a></td>
              <td>${esc((() => { const id = (booking && booking.vehicle_type_id) || job.vehicle_type_id; const t = id ? S().getById('vehicleTypes', id) : null; return t ? t.name : '—'; })())}</td>
              <td class="small">${esc(S().getLocationName(job.start_location_id))} → ${esc(S().getLocationName(job.end_location_id))}</td>
              <td>${esc((booking && booking.supplier) || '—')}</td>
              <td>${global.UI.statusBadge((booking && booking.status) || job.status)}</td>
            </tr>`).join('')}</tbody>
          </table></div></div>` : '<div class="small text-muted">No outside vehicles today.</div>'}
        </div>`;
      container.querySelectorAll('.ask-back').forEach(b => b.addEventListener('click', () => {
        const v = S().getById('vehicles', b.getAttribute('data-id'));
        if (v) askBringBack(v, render);
      }));
    }
    render();
  });

  // ---------------- Drivers ----------------
  global.Router.register('/fleet-board/drivers', ({ container }) => {
    function render() {
      const ref = S().getRefDate();
      const list = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active').map(d => ({ d, st: O().getDriverStatusAt(d.id), day: O().getDriverDaySummary(d.id, ref) }));
      const n = (code) => list.filter(x => x.st.code === code).length;
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Fleet board', subtitle: `Every vehicle and driver at ${S().getNowTime()} on ${V().formatDayShort(ref)}: busy, free, and until when.`, breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Fleet board' }] })}
        ${tabs('drivers')}
        <div class="row g-2 mb-3">
          ${[['Free', n('free') + n('on_call')], ['Driving', n('driving')], ['On break', n('break')], ['In production', n('production')], ['Off duty or on leave', n('leave') + n('weekly_off') + n('off_duty') + n('unavailable')]].map(([l, c]) => `<div class="col-6 col-md"><div class="r7-count"><div class="small text-muted">${l}</div><div class="fs-5 fw-bold">${c}</div></div></div>`).join('')}
        </div>
        <div class="row g-3">
          ${list.map(({ d, st, day }) => {
            const part = S().isPartTime(d);
            return `<div class="col-md-6 col-xl-4"><div class="status-card status-stripe-${st.tone}">
              <div class="status-head">
                <div><a href="#/drivers/detail/${d.id}" class="fw-bold text-decoration-none">${esc(d.full_name)}</a><div class="small text-muted">${esc(d.driver_type)} · ${esc((d.licence_categories || []).join(', '))} · duty ${esc(d.duty_start)}–${esc(d.duty_end)}</div></div>
                ${global.UI.liveStatus(st)}
              </div>
              <div class="small">${st.code === 'break' ? `On break since ${esc(st.since || '')}${st.break ? ` · ${esc(S().getVehicleFullLabel(st.break.vehicle_id))} at ${esc(S().getLocationName(st.break.location_id))}` : ''}` : (st.duty ? `<a href="${dutyLink(st.duty)}">${esc(st.duty.ref)}</a> ${esc(st.duty.title)} · ${esc(S().getVehicleLabel(st.duty.vehicle_id))}` : esc(st.detail || ''))}</div>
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
          message: 'This driver is working in production now. Create a trip for this driver; the system records the release and tells the production manager.',
          confirmLabel: 'Create trip for this driver', onConfirm: () => global.Router.navigate(`/trip-sheets/add?driver=${id}`)
        });
      }));
    }
    render();
  });

  // ---------------- Live map ----------------
  let mapView = null;
  global.Router.register('/fleet-board/map', ({ container }) => {
    function seenText(at) {
      const day = (at || '').slice(0, 10);
      const time = (at || '').slice(11, 16);
      if (!time) return '—';
      if (day !== S().getRefDate()) return `${time}, last known`;
      const age = S().getNowMinutes() - V().timeToMinutes(time);
      if (age > 5) return `${time}, last known`;
      if (age <= 0) return `${time}, just now`;
      if (age === 1) return `${time}, 1 min ago`;
      return `${time}, ${age} min ago`;
    }
    function nextStop(jobId) {
      const t = global.RequestService.tasksOfTrip(jobId).find(x => !x.outcome && x.status !== 'Cancelled' && !x.trip_point);
      return t ? S().getLocationName(t.location_id) : '—';
    }
    function render() {
      const rows = global.RequestService.livePositions().map(p => {
        const v = S().getById('vehicles', p.vehicle_id);
        return { ...p, plate: v ? v.registration_number : '—', next: nextStop(p.job_id), seen: seenText(p.at) };
      });
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Fleet board', subtitle: 'Vehicles that are on a trip or a run. A break or off duty is not shown.', breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Fleet board' }] })}
        ${tabs('map')}
        <p class="small text-muted">Vehicles on a break or off duty are not on the map.</p>
        ${rows.length ? `<div class="r7-map-layout">
          <div id="fleetMap" class="r7-map-canvas"></div>
          <div class="enterprise-card r7-map-list"><div class="list-unstyled mb-0">
            ${rows.map(p => `<button type="button" class="r7-map-row px-3 py-2 border-bottom" data-lat="${p.latitude}" data-lng="${p.longitude}" data-job="${p.job_id}">
              <div class="fw-semibold">${esc(p.plate)} · ${esc(p.driver)}</div>
              <div class="small">${esc(p.trip_number)} · Next: ${esc(p.next)}</div>
              <div class="small text-muted">${esc(p.seen)}</div>
            </button>`).join('')}
          </div></div>
        </div>` : `<div class="enterprise-card">${global.UI.emptyState('No vehicle is on a trip or run right now.')}</div>`}`;
      if (!rows.length || !global.MapUI) return;
      const el = container.querySelector('#fleetMap');
      const map = global.MapUI.create(el, mapView ? { center: [mapView.lat, mapView.lng], zoom: mapView.zoom } : {});
      let trackJob = null;
      const placePoint = (locId, label, tone) => {
        const loc = locId ? S().getById('locations', locId) : null;
        if (!loc || loc.latitude == null || loc.longitude == null) return null;
        return { lat: Number(loc.latitude), lng: Number(loc.longitude), label: label || loc.name, tone: tone || 'warning' };
      };
      const trackPoints = (jobId) => {
        const job = S().getById('jobs', jobId);
        if (!job) return [];
        const start = placePoint(job.start_location_id, `Start · ${S().getLocationName(job.start_location_id)}`);
        const stops = global.RequestService.tasksOfTrip(jobId).filter(t => !t.trip_point && t.status !== 'Cancelled').map(t => placePoint(t.location_id, S().getLocationName(t.location_id)));
        return [start, ...stops].filter(Boolean);
      };
      const vehicleMarkers = () => rows.map(p => ({
        lat: p.latitude, lng: p.longitude, label: p.plate, tag: p.plate, tone: 'info',
        popupHtml: `<div class="small"><div class="fw-semibold">${esc(p.plate)}</div><div>${esc(p.driver)}</div><div>${esc(p.trip_number)}</div><div>Next: ${esc(p.next)}</div><div>${esc(p.seen)}</div><a href="#/trip-sheets/detail/${esc(p.job_id)}?tab=route">Route</a><div><button type="button" class="btn btn-link btn-sm p-0 r7-track" data-job="${esc(p.job_id)}">${trackJob === p.job_id ? 'Hide track' : 'Show track'}</button></div></div>`
      }));
      const paint = () => {
        map.setMarkers(vehicleMarkers().concat(trackJob ? trackPoints(trackJob) : []));
        map.setPolyline(trackJob ? global.RequestService.pingsFor(trackJob).map(x => ({ lat: x.latitude, lng: x.longitude })) : []);
      };
      paint();
      if (!mapView) map.fit();
      map.map.on('moveend', () => {
        const c = map.map.getCenter();
        mapView = { lat: c.lat, lng: c.lng, zoom: map.map.getZoom() };
      });
      const openAt = (lat, lng) => {
        const visit = (layer) => {
          if (layer.eachLayer) layer.eachLayer(visit);
          if (!layer.getLatLng || !layer.getPopup) return;
          if (!layer.getPopup()) return;
          const ll = layer.getLatLng();
          if (Math.abs(ll.lat - lat) < 0.00002 && Math.abs(ll.lng - lng) < 0.00002) layer.openPopup();
        };
        map.map.eachLayer(visit);
      };
      const bindTrack = (root) => {
        const btn = root && root.querySelector('.r7-track');
        if (!btn) return;
        btn.onclick = (e) => {
          e.preventDefault();
          const id = btn.getAttribute('data-job');
          const row = rows.find(p => p.job_id === id);
          trackJob = trackJob === id ? null : id;
          paint();
          if (row) openAt(Number(row.latitude), Number(row.longitude));
        };
      };
      map.map.on('popupopen', (ev) => {
        bindTrack(ev.popup.getElement());
        setTimeout(() => bindTrack(ev.popup.getElement()), 0);
      });
      container.querySelectorAll('.r7-map-row').forEach(row => {
        row.addEventListener('click', () => {
          container.querySelectorAll('.r7-map-row').forEach(x => x.classList.remove('active'));
          row.classList.add('active');
          openAt(Number(row.dataset.lat), Number(row.dataset.lng));
        });
      });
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

      const row = (label, sub, inner, attrs, rowAttrs = '') => `<div class="cal-row" ${rowAttrs}><div class="cal-label"><div class="fw-semibold">${label}</div><div class="small text-muted">${sub}</div></div><div class="cal-track" ${attrs}>${inner}${nowM !== null ? `<div class="cal-now" style="left:${pct(nowM)}%"></div>` : ''}</div></div>`;
      const breakBar = (b) => {
        const s = V().timeToMinutes((b.started_at || '').slice(11, 16));
        let e = b.ended_at ? V().timeToMinutes((b.ended_at || '').slice(11, 16)) : (date === ref ? S().getNowMinutes() : (s || 0) + 30);
        if (b.ended_at && (b.ended_at || '').slice(0, 10) !== date) e = DAY_END;
        if (s === null || e === null || e <= s) return '';
        if (e <= DAY_START || s >= DAY_END) return '';
        const left = pct(s);
        const width = Math.max(0.8, pct(e) - left);
        return `<div class="cal-bar break" data-break="${esc(b.id)}" style="left:${left}%;width:${width}%" title="${esc(`${b.id} ${b.break_type} ${(b.started_at || '').slice(11, 16)}`)}">${esc(b.break_type)}<br><span class="opacity-75">${esc((b.started_at || '').slice(11, 16))}</span></div>`;
      };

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
        inner += S().peek('driverBreaks').filter(b => b.driver_id === d.id && (b.started_at || '').slice(0, 10) === date).map(breakBar).join('');
        return row(esc(d.full_name), `${esc(d.driver_type)}${leave ? ' · <span class="text-warning-emphasis">On leave</span>' : (wo ? ' · Weekly off' : '')}`, inner, `data-driver="${d.id}"`);
      }).join('');

      const unassigned = duties.filter(d => !d.driver_id && d.start < DAY_END);
      const weekDay = S().isoWeekday(date);
      const weekStart = V().addDaysToDate(date, 1 - weekDay);
      const weekEnd = V().addDaysToDate(weekStart, 6);
      const flex = S().peek('vehicleRequests').filter(r => {
        const pri = r.priority === 'Normal' || !r.priority ? 'Fixed' : r.priority;
        if (pri !== 'Flexible' || !['Pending', 'Change requested'].includes(r.status)) return false;
        const from = (r.window_from || '').slice(0, 10);
        const to = (r.needed_by || '').slice(0, 10);
        return from && to && from <= weekEnd && to >= weekStart;
      }).sort((a, b) => String(a.needed_by).localeCompare(String(b.needed_by)));
      const firstStop = (r) => {
        const t = global.RequestService.tasksOfRequest(r.id)[0];
        return S().getLocationName(t ? t.location_id : r.start_location_id);
      };
      const byWhen = (iso) => {
        const day = new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' });
        return `by ${day} ${(iso || '').slice(11, 16)}`;
      };
      const outsideJobs = S().peek('jobs').filter(j => j.vehicle_mode === 'outside' && j.date === date && j.status !== 'Cancelled');
      const outBars = outsideJobs.map(j => {
        const w = O().jobWindow(j, date);
        if (!w || w.end <= DAY_START || w.start >= DAY_END) return '';
        const booking = global.RequestService.outsideBookingForJob(j.id);
        const left = pct(w.start);
        const width = Math.max(0.8, pct(w.end) - left);
        const href = booking ? `#/outside-vehicles/detail/${booking.id}` : `#/trip-sheets/detail/${j.id}`;
        return `<a href="${href}" class="cal-bar trip" style="left:${left}%;width:${width}%" title="${esc(j.trip_number || '')}">${esc(j.trip_number || 'Outside')}<br><span class="opacity-75">${esc((booking && booking.supplier) || j.status)}</span></a>`;
      }).join('');
      const outRow = row('Outside vehicles', outsideJobs.length ? `${outsideJobs.length} on this day` : 'None this day', outBars, '', 'data-outside="1"');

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
          <span><i style="background:#fde68a;border-style:dashed"></i>Break</span>
          ${nowM !== null ? '<span><i style="background:#dc2626;width:3px"></i>Now</span>' : ''}
        </div>
        <div class="enterprise-card p-3 mb-3">
          <div class="fw-bold mb-2">Flexible requests waiting this week</div>
          ${flex.length ? `<div class="r7-flex-strip">${flex.map(r => `<a class="r7-flex-card text-decoration-none border rounded p-2" href="#/vehicle-requests/detail/${r.id}">
            <div class="fw-semibold text-reset">${esc(global.UI.departmentName(r.department_id))} · ${esc(r.id)}</div>
            <div class="small text-reset">${esc(firstStop(r))}</div>
            <div class="small text-muted">${esc(byWhen(r.needed_by))}</div>
          </a>`).join('')}</div>` : '<div class="small text-muted">No flexible requests are waiting this week.</div>'}
        </div>
        ${unassigned.length ? `<div class="alert alert-warning py-2 small">${unassigned.length} run(s) or trip(s) on this day have no driver: ${unassigned.map(d => `<a href="${dutyLink(d)}">${esc(d.title)} ${V().minutesToTime(d.start)}</a>`).join(', ')}.</div>` : ''}
        <div class="enterprise-card cal-wrap">
          <div class="cal-grid">
            <div class="cal-row cal-head"><div class="cal-label fw-semibold">${V().formatDayShort(date)}</div><div class="cal-track">${hours.join('')}</div></div>
            <div class="cal-row"><div class="cal-label small fw-bold text-uppercase text-muted" style="background:#f8fafc">Vehicles</div><div class="cal-track" style="height:26px;background:#f8fafc"></div></div>
            ${vehRows}
            <div class="cal-row"><div class="cal-label small fw-bold text-uppercase text-muted" style="background:#f8fafc">Drivers</div><div class="cal-track" style="height:26px;background:#f8fafc"></div></div>
            ${drvRows}
            <div class="cal-row"><div class="cal-label small fw-bold text-uppercase text-muted r7-group-label" style="background:#f8fafc">Outside</div><div class="cal-track" style="height:26px;background:#f8fafc"></div></div>
            ${outRow}
          </div>
        </div>`;

      const go = (d) => { date = d; global.Router.navigate(`/fleet-board/calendar?date=${d}`); };
      container.querySelector('#calPrev').addEventListener('click', () => go(V().addDaysToDate(date, -1)));
      container.querySelector('#calNext').addEventListener('click', () => go(V().addDaysToDate(date, 1)));
      container.querySelector('#calToday').addEventListener('click', () => go(ref));
      container.querySelector('#calDate').addEventListener('change', e => { if (e.target.value) go(e.target.value); });
      container.querySelectorAll('.cal-bar.break').forEach(el => el.addEventListener('click', e => e.stopPropagation()));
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
